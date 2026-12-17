# AgendaPsi — Guía de puesta en producción

La app funciona **sin configuración** en modo demostración local (datos en `localStorage`, cuentas demo). Para operar en producción con datos reales, correos y Google Calendar sigue estos pasos.

## 1. Cuentas y proyectos necesarios

- **Supabase** (Postgres + Auth + Edge Functions).
- **Resend** (correo transaccional; plan gratuito sirve para empezar).
- **Google Cloud** (OAuth para Google Calendar).
- **Vercel** (frontend Vite).
- Un correo y cuenta bancaria de AgendaPsi para recibir las transferencias de los psicólogos.

## 2. Supabase

1. Crea un proyecto en https://supabase.com y anota `Project URL`, `anon key` y `service_role key`.
2. Aplica las migraciones (con Supabase CLI o pegando el SQL en el editor):
   ```bash
   supabase link --project-ref <tu-project-ref>
   supabase db push
   ```
   Migraciones:
   - `supabase/migrations/20261216000000_init.sql`: tablas, RLS, vistas públicas y RPCs (`book_appointment`, `cancel_appointment_by_token`, `get_busy_intervals`, `reschedule_appointment`, `admin_activate_days`, `admin_set_status`).
   - `supabase/migrations/20261216000001_reminders.sql`: columna de aviso de fin de prueba.
   - `supabase/migrations/20261216000002_hardening.sql`: endurecimiento (column grants y trigger anti-escalada en `profiles`, RLS de solo lectura al vencer la suscripción, RPC atómica `replace_availability`, trigger de outbox para Google Calendar, triggers de rate limiting, reseteo de recordatorio al reprogramar, avisos de vencimiento y secretos de calendario).
3. Ejecuta `supabase/seed.sql` para crear la fila de `platform_settings` (datos bancarios de ejemplo; edítalos luego desde `/admin/ajustes`).
4. En **Authentication → Providers → Email**, en producción se recomienda mantener activada la confirmación de correo (el formulario de registro muestra el aviso “Te enviamos un correo para confirmar tu cuenta…”). Para pruebas locales puedes desactivarla. El registro crea el perfil automáticamente con un trigger.
5. Crea tu cuenta de administrador desde la app (`/register`), luego promuévela en SQL:
   ```sql
   update public.profiles
   set role = 'admin', onboarded = true, slug = 'administracion'
   where email = 'tu-correo@ejemplo.cl';
   ```
6. Configura los secrets de las Edge Functions:
   ```bash
   supabase secrets set \
     RESEND_API_KEY=re_... \
     EMAIL_FROM="AgendaPsi <hola@tu-dominio.cl>" \
     GOOGLE_CLIENT_ID=... \
     GOOGLE_CLIENT_SECRET=... \
     GOOGLE_REDIRECT_URI="https://<tu-project-ref>.supabase.co/functions/v1/google-calendar/callback" \
     APP_URL="https://tu-dominio.cl" \
     TOKEN_ENCRYPTION_KEY="<cadena-larga-aleatoria-para-cifrar-tokens-oauth>" \
     CRON_SECRET="<cadena-larga-aleatoria>"
   ```
   `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` los inyecta Supabase automáticamente en las Edge Functions.
7. Despliega las funciones:
   ```bash
   supabase functions deploy notify
   supabase functions deploy google-calendar
   supabase functions deploy reminders --no-verify-jwt
   ```
   `notify` y `google-calendar` se invocan desde la app con la sesión/anon key; `badge`/correos internos y `reminders` se invocan con `service_role` o `x-cron-secret`. `notify` solo permite los tipos públicos de reserva (`booking_created`, `booking_cancelled`, `booking_rescheduled`) con deduplicación en `notification_log`; el resto (`reminder`, `trial_ending`, `subscription_ending`, `transfer_reported`) exige `service_role`. `google-calendar` exige usuario autenticado para `connect`, `disconnect` y `process_outbox`; `freebusy` es público pero solo devuelve intervalos ocupados de perfiles públicos activos en ventanas acotadas (máx. 45 días alrededor de hoy).

## 3. Recordatorios automáticos (cron)

Programa `reminders` cada hora. Opciones:

- **Supabase Scheduled Functions** (Dashboard → Edge Functions → Schedules / Cron): crea un schedule horario que invoque `reminders` con el header `x-cron-secret`.
- O con `pg_cron` + `pg_net` en el SQL editor:
  ```sql
  select cron.schedule(
    'agendapsi-reminders',
    '0 * * * *',
    $$
    select net.http_post(
      url := 'https://<tu-project-ref>.supabase.co/functions/v1/reminders',
      headers := '{"Content-Type":"application/json","x-cron-secret":"<CRON_SECRET>"}'::jsonb,
      body := '{}'::jsonb
    );
    $$
  );
  ```

La función `reminders`:
- Envía recordatorios por correo a pacientes de citas confirmadas dentro de las próximas 24 h (marca `reminder_sent_at`).
- Avisa a psicólogos cuyo trial termina en las próximas 24 h y no han reportado transferencia (marca `trial_notice_sent_at`).
- Avisa a suscripciones activas cuyo período pagado vence en las próximas 24 h (marca `paid_notice_sent_at`).
- Procesa la cola `calendar_sync_jobs` de Google Calendar.

## 4. Google Calendar

1. En Google Cloud Console crea un proyecto y habilita **Google Calendar API**.
2. Configura la **OAuth consent screen** (tipo External; para uso productivo con cuentas fuera de pruebas, publícala).
3. Crea credenciales **OAuth Client ID** (Web application):
   - Authorized redirect URI: `https://<tu-project-ref>.supabase.co/functions/v1/google-calendar/callback`
   - Authorized JavaScript origin: tu dominio de Vercel/local.
4. Guarda Client ID y Client Secret en los secrets de Supabase (paso 2.6).

Cómo funciona:
- “Conectar Google Calendar” llama a `google-calendar` con `action: connect`, que devuelve la URL OAuth firmada con HMAC. El callback guarda los tokens **cifrados con AES-GCM** (`TOKEN_ENCRYPTION_KEY`) en `calendar_connections`.
- Los clientes solo pueden leer columnas no sensibles de `calendar_connections` (columna-level grants); los tokens nunca llegan al navegador. La escritura/desconexión ocurre en la Edge Function con service role.
- Al mostrar horarios, el frontend invoca `freebusy` con **timeout de 2 s** (cliente y servidor); si Google no responde, los cupos según AgendaPsi se muestran igual y la reserva no se bloquea.
- Al confirmar una reserva, el adaptador re-consulta Google Calendar (timeout 2 s) y rechaza si el horario quedó ocupado; si Google falla, la reserva continúa.
- Un trigger en `appointments` (`enqueue_calendar_sync`) encola atómicamente `create`, `update` o `delete` en `calendar_sync_jobs` al crear, cancelar o reprogramar una cita (si el calendario está conectado). Si la API de Google falla, la cola reintenta con backoff (máximo 5 intentos); “Reintentar pendientes” procesa la cola sin descartar trabajos y el panel muestra el estado.
- Los trabajos `create/update` nunca crean eventos para citas que ya no están confirmadas; si existía un `google_event_id` se elimina.
- AgendaPsi es la fuente de verdad; los eventos externos ocupados de Google bloquean cupos solo cuando Google responde dentro del timeout.

> Nota de seguridad: `notify` no puede ser invocado por anónimos para recordatorios/avisos internos; las reservas usan deduplicación en `notification_log` para evitar correos repetidos. El rate limiting de reservas es por correo/profesional (máx. 5 por correo en 24 h, 3 próximas confirmadas, 20 en 10 min por profesional). Para producción con alto tráfico, complementa con throttling por IP/CAPTCHA en un borde (p. ej. Cloudflare Turnstile o Vercel Edge).

## 5. Vercel (frontend)

1. Sube el repo a GitHub e impórtalo en Vercel.
2. Configura las variables de entorno:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
3. Build command `npm run build`, output `dist`. El SPA usa rutas como `/:slug`, `/app`, `/admin`; Vercel debe redirigir todo a `index.html`.
4. Sin las variables `VITE_SUPABASE_*`, la app se despliega en **modo demo** (datos locales). Úsalas solo en previews/demos, no en producción.

## 6. Flujo de suscripción manual

1. Cada psicólogo nuevo queda en `trial` por 14 días desde el registro.
2. Al vencer (o si está en `past_due`/`suspended`), el panel queda en solo lectura y la página pública muestra “Temporalmente no disponible”; las citas confirmadas, sus recordatorios y links de cancelación siguen funcionando.
3. El psicólogo transfiere $9.900 CLP y pulsa “Ya transferí” en `/app/suscripcion`; se notifica a los admins.
4. Un admin entra a `/admin`, verifica la transferencia y pulsa “Activar 30 días” (registra el pago y suma 30 días desde `max(hoy, fecha pagada)`). También puede suspender/reactivar y editar los datos bancarios en `/admin/ajustes`.

## 7. Verificación local

```bash
npm install
npm run dev        # modo demo con datos de ejemplo
npm run test -- --run
npm run build
```

Cuentas demo (solo sin `VITE_SUPABASE_*`):
- Psicóloga: `ana@agendapsi.cl` / `demo1234` → página pública `/dra-ana-perez`.
- Admin: `admin@agendapsi.cl` / `admin1234`.

## 8. Seguridad del MVP

- `profiles`: los usuarios solo pueden actualizar columnas seguras (grant por columna) y un trigger bloquea cambios en `role`, `plan_status`, fechas de suscripción y avisos; se impide auto-promoverse a admin o auto-activarse.
- Read-only: al vencer la prueba/suscripción o quedar suspendida, RLS impide modificar perfil, servicios, horarios y bloqueos; las citas existentes se pueden seguir gestionando (cancelar/completar) y la página pública no acepta reservas nuevas.
- `book_appointment` tiene límites de largo de campos y matemática de duración por segundos (no envuelve medianoche), además de los chequeos de rate limit y el advisory lock anti-doble-reserva.
- `replace_availability` reemplaza las ventanas en una sola transacción; el onboarding publica el perfil (`onboarded=true`) recién después de crear servicios y horarios.
- Con la confirmación de correo activada en Supabase Auth, el registro requiere verificar el correo antes de iniciar sesión.

## 9. Antes de atender pacientes reales

- Edita los datos bancarios en `/admin/ajustes`.
- Revisa los textos legales (`/legal/terminos`, `/legal/privacidad`) con asesoría si corresponde.
- Configura Resend con un dominio verificado y `EMAIL_FROM`.
- Prueba de punta a punta: registro → onboarding → reserva pública con cupo ocupado → cancelación con token → transferencia → activación admin.
- Considera activar confirmación de correo en Supabase Auth antes de abrir el registro masivo.
