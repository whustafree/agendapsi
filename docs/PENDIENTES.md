# AgendaPsi — Pendientes para continuar en otro PC

Fecha: 2026-12-17
Repositorio: https://github.com/whustafree/agendapsi (rama `main`)

## Estado actual

- Código completo del MVP subido a GitHub.
- `npm run dev` funciona en **modo demo** sin configurar nada (datos en `localStorage`).
- **121 tests pasando**; CI (`.github/workflows/ci.yml`) en verde.
- Workflow de deploy a Vercel creado (`.github/workflows/deploy.yml`), pero **aún no se ejecuta el deploy** porque falta el secreto `VERCEL_TOKEN` en GitHub.
- Supabase, Resend y Google Calendar están implementados en código y documentados en `docs/SETUP.md`, pero **no configurados** en cuentas reales todavía.

## 1. Clonar y probar en el otro PC

```bash
git clone https://github.com/whustafree/agendapsi.git
cd agendapsi
npm ci
npm run dev
```

Abre http://localhost:5173.

Cuentas demo (solo modo demo):
- Psicóloga: `ana@agendapsi.cl` / `demo1234` → página pública en `/dra-ana-perez`
- Admin: `admin@agendapsi.cl` / `admin1234`

## 2. Desplegar en Vercel

1. Crea un token en https://vercel.com/account/tokens.
2. En GitHub: **Settings → Secrets and variables → Actions → New repository secret**:
   - Nombre: `VERCEL_TOKEN`
   - Valor: el token de Vercel
3. Revisa el scope en `.github/workflows/deploy.yml`: actualmente usa `prestafamilis-projects`. Si tu equipo/scope de Vercel es otro, cámbialo.
4. Ejecuta el workflow manualmente: **Actions → Deploy to Vercel → Run workflow** (o haz un push a `main`).
5. Copia la URL de producción que muestre el log de Vercel.

Nota: sin variables de Supabase, el deploy de Vercel queda en **modo demo** (funciona, pero los datos viven en el navegador de cada visitante). Para producción real, sigue el punto 3.

## 3. Configurar producción real

Sigue la guía detallada en [`docs/SETUP.md`](./SETUP.md). Resumen:

### Supabase
1. Crear proyecto en https://supabase.com.
2. Aplicar en orden las migraciones de `supabase/migrations/`:
   - `20261216000000_init.sql`
   - `20261216000001_reminders.sql`
   - `20261216000002_hardening.sql`
3. Ejecutar `supabase/seed.sql`.
4. Crear tu cuenta desde `/register` y promoverla a admin:
   ```sql
   update public.profiles
   set role = 'admin', onboarded = true, slug = 'administracion'
   where email = 'TU-CORREO@ejemplo.cl';
   ```
5. Configurar secrets de Edge Functions (`supabase secrets set`):
   - `RESEND_API_KEY`
   - `EMAIL_FROM`
   - `GOOGLE_CLIENT_ID`
   - `GOOGLE_CLIENT_SECRET`
   - `GOOGLE_REDIRECT_URI` (https://<project-ref>.supabase.co/functions/v1/google-calendar/callback)
   - `APP_URL` (tu URL de Vercel)
   - `TOKEN_ENCRYPTION_KEY` (cadena larga aleatoria)
   - `CRON_SECRET` (cadena larga aleatoria)
6. Desplegar funciones:
   ```bash
   supabase functions deploy notify
   supabase functions deploy google-calendar
   supabase functions deploy reminders --no-verify-jwt
   ```
7. Programar el cron horario de `reminders` (ver `docs/SETUP.md`, sección 3).
8. En Vercel, agregar variables de entorno y redeploy:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
9. Editar datos bancarios reales en `/admin/ajustes`.

### Resend
- Crear cuenta en https://resend.com.
- Verificar dominio o remitente.
- Crear API key y configurarla como `RESEND_API_KEY`; ajustar `EMAIL_FROM`.

### Google Calendar
- Crear proyecto en Google Cloud Console.
- Habilitar **Google Calendar API**.
- Configurar OAuth consent screen.
- Crear OAuth Client ID (Web) con redirect URI `https://<project-ref>.supabase.co/functions/v1/google-calendar/callback`.
- Guardar Client ID/Secret en los secrets de Supabase.

## 4. Prueba de punta a punta antes de abrir a pacientes

- [ ] Registro → confirmación de correo (si está activada) → onboarding en 3 pasos.
- [ ] Reserva pública en `/<slug>` con un cupo libre.
- [ ] Intentar reservar el mismo cupo dos veces (debe rechazar la segunda).
- [ ] Correo de confirmación al paciente y aviso al psicólogo.
- [ ] Link de cancelación y cancelación efectiva hasta 24 h antes.
- [ ] Recordatorio 24 h antes (probar invocando `reminders` manualmente).
- [ ] Google Calendar: conectar, verificar evento creado y bloqueo de horarios ocupados.
- [ ] “Ya transferí” en Suscripción → aparece el aviso en `/admin`.
- [ ] Admin “Activar 30 días” → registra pago y cambia estado a activa.
- [ ] Suspender cuenta → la página pública muestra “Temporalmente no disponible” y el panel queda en solo lectura.
- [ ] Revisar `/legal/terminos` y `/legal/privacidad`.
- [ ] Cambiar la contraseña de las cuentas demo si se usan en producción o desactivar el modo demo configurando Supabase.

## 5. Seguridad / limpieza

- No hay tokens ni secretos commiteados en el repositorio (`.env` está en `.gitignore`).
- El token de GitHub compartido por chat conviene rotarlo: https://github.com/settings/tokens
- Antes de atender pacientes reales, revisa la sección “Seguridad del MVP” de `docs/SETUP.md`.

## 6. Estado de workflows al dejar el repo

- **CI**: ✅ success (lint, typecheck, 121 tests, build).
- **Deploy to Vercel**: ✅ success del workflow, pero el paso de deploy se omite hasta agregar `VERCEL_TOKEN`.
