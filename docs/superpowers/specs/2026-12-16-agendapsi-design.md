# AgendaPsi — Diseño

Fecha: 2026-12-16
Estado: propuesta para aprobación

## 1. Intención y por qué

Ofrecer una web de **agenda online para psicólogos y consultas psicológicas** en Chile. El negocio es vender el software por **suscripción mensual fija**: los psicólogos cobran sus sesiones aparte (transferencia, efectivo o su propio link de pago) y pagan a AgendaPsi por usar la plataforma.

Queremos validar primero con una **consulta piloto** (1 a 3 profesionales) sin construir un marketplace ni intermediar pagos de pacientes. La suscripción se cobra al inicio por **transferencia manual** con activación por un administrador.

## 2. Objetivos

- Permitir que un psicólogo publique sus horas disponibles y reciba reservas sin ida y vuelta por WhatsApp.
- Sincronizar la agenda con Google Calendar (crear eventos y bloquear horarios ocupados).
- Enviar confirmaciones y recordatorios automáticos por correo.
- Gestionar el cobro de la suscripción por transferencia manual: prueba de 14 días, aviso de vencimiento y activación manual.
- Ser multi-profesional desde el modelo de datos (cada psicólogo/consulta tiene su propia página), aunque el piloto arranque con una sola consulta.
- Interfaz en español, montos en CLP, zona horaria `America/Santiago`.

## 3. No-objetivos (fuera del MVP)

- No procesar pagos de pacientes ni emitir boletas por sesiones. El paciente paga directo al psicólogo.
- No marketplace público con búsqueda de psicólogos ni reseñas.
- No videollamadas integradas.
- No app móvil nativa (la web será responsive; PWA instalable más adelante).
- No integración con WhatsApp en el MVP (solo correo).
- No facturación electrónica ni pasarela de pago automática para la suscripción.

## 4. Anti-objetivos (qué haría fracasar el producto)

- Pedir demasiados datos clínicos sensibles al paciente al reservar.
- Que el psicólogo tenga que configurar cosas técnicas complejas para empezar a recibir reservas.
- Bloquear la agenda por errores de zona horaria o dobles reservas.
- Que el cobro manual se vuelva inmanejable (mora, activaciones olvidadas).

## 5. Restricciones

- Psicólogos regulados por la Superintendencia de Salud en Chile: la web solo presta el servicio de agenda; no da indicaciones clínicas ni publica puntajes/rankings.
- Datos de salud: minimizar la información solicitada y proteger los datos personales (Ley 19.628 / nueva ley de protección de datos). Nunca mostrar el "motivo de consulta" en la página pública.
- Tienda de pagos: no se toca dinero de pacientes.
- Stack preferido por el equipo: React 19 + TypeScript + Vite + Tailwind CSS, Supabase (Postgres, Auth, RLS, Edge Functions), despliegue en Vercel. Correo transaccional con Resend (plan gratuito). Google Calendar API con OAuth.
- Un solo desarrollador inicialmente; simplicidad operativa.

## 6. Enfoques considerados

1. **SaaS por suscripción con cobro manual** (elegido): página pública por psicólogo, panel de agenda, Google Calendar, correos, activación manual tras transferencia. Bajo riesgo legal y de pagos; fácil de empezar.
2. **Freemium**: gratis limitado y plan pago. Elegido como mecánica comercial complementaria (prueba de 14 días), pero no como único modelo para el MVP.
3. **Marketplace con comisión por reserva**: requería intermediar pagos de pacientes, boletas y devoluciones, además de mucha más complejidad. Descartado porque los psicólogos cobran aparte.

**Decisión comercial del MVP**: un plan único de **$9.900 CLP/mes por psicólogo**, con **14 días de prueba gratuita**. Durante el piloto el cobro es por transferencia manual; el administrador activa o renueva la cuenta.

## 7. Decisiones de diseño

### Roles
- **Psicólogo (tenant)**: se registra por correo/contraseña, crea su perfil profesional, configura servicios, horarios y conexión con Google Calendar.
- **Paciente**: no crea cuenta. Reserva desde la página pública `/[slug]` con nombre, email, teléfono (opcional) y motivo (opcional, texto libre corto). Recibe confirmación y recordatorio por correo.
- **Admin de la plataforma**: ve todos los tenants, su estado de suscripción, y activa/renueva cuentas manualmente tras confirmar la transferencia.

### Modelo de datos (Postgres/Supabase)
- `profiles`: un registro por usuario psicólogo (`id` = auth.uid, `slug` único, nombre visible, especialidad, foto, bio, `timezone` default `America/Santiago`, `plan_status`: `trial|active|past_due|suspended`, `trial_ends_at`, `subscription_paid_until`, `transfer_instructions`, `is_admin`).
- `services`: `id`, `profile_id`, nombre, duración en minutos, precio referencial CLP, activo.
- `availability_rules`: `profile_id`, día de la semana (0-6), hora inicio, hora fin, duración del slot (por defecto según servicio). Se guarda en hora local `America/Santiago`.
- `time_off`: bloqueos manuales de fechas/horas.
- `appointments`: `id`, `profile_id`, `service_id`, `starts_at` (timestamptz), `ends_at`, paciente nombre/email/teléfono, `reason` (opcional), `status` (`confirmed|cancelled|completed|no_show`), `google_event_id`, `reminder_sent_at`, `created_at`.
- `calendar_connections`: `profile_id`, tokens OAuth de Google (cifrados en reposo), `calendar_id` (default `primary`), `sync_enabled`.
- `calendar_sync_jobs` (outbox): `id`, `profile_id`, `appointment_id`, `action` (`create|update|delete`), `attempts`, `last_error`, `run_after`, `done_at`.
- `subscription_payments`: `profile_id`, fecha, monto, período desde/hasta, nota, `confirmed_by`, `confirmed_at`.
- `platform_settings`: datos bancarios de AgendaPsi mostrados al psicólogo para transferir.

Row Level Security: cada psicólogo solo ve/edita sus propios datos. Paciente anónimo solo puede leer servicios/horarios públicos de un perfil activo y crear una reserva a través de una Edge Function (no acceso directo a tablas).

### Flujo del psicólogo
1. Registro → onboarding guiado (3 pasos: perfil profesional, servicios, horarios).
2. Obtiene su página pública `agendapsi.cl/<slug>` y prueba reservando él mismo.
3. Opcional: conecta Google Calendar (botón "Conectar" con OAuth). Lee eventos ocupados y crea un evento por reserva.
4. Ve sus citas en un calendario/lista, puede reprogramar, cancelar (dispara correo al paciente) y marcar asistida/no asistida.
5. Suscripción: durante 14 días ve la app completa; un banner indica días restantes. Al terminar, se muestra pantalla de "Cuenta pendiente" con datos bancarios para transferir y un botón "Ya transferí" (notifica al admin). El admin marca activo el pago (fecha desde/hasta) y el acceso se reactiva. Si no paga, la página pública deja de aceptar reservas pero se conservan los datos.

### Flujo del paciente
1. Entra a `agendapsi.cl/<slug>`, ve perfil, servicios y horarios disponibles en el calendario (solo slots libres según disponibilidad, bloqueos, citas existentes y eventos de Google Calendar).
2. Elige servicio y hora → completa datos → confirma. La reserva es atómica (evita doble reserva con una función RPC/transacción).
3. Recibe correo de confirmación con datos de la sesión. Si el psicólogo configuró instrucciones de pago, se incluyen en el correo ("Pago por transferencia a…" o link externo). El paciente paga directo al psicólogo.
4. Recibe recordatorio por correo 24 horas antes (tarea programada de Supabase Edge Functions/Cron).
5. Puede cancelar desde un link firmado en el correo.

### Página pública
- Ruta `/[slug]`: foto, nombre, especialidad, bio, servicios con duración y precio referencial, selector de fecha/hora y formulario de reserva. Responsive. No muestra datos de pacientes.

### Correos
- Confirmación al paciente y aviso al psicólogo al crear reserva.
- Recordatorio al paciente 24 h antes (Supabase Scheduled Function con verificación).
- Cancelación/reprogramación.
- Aviso al admin cuando un psicólogo marca "Ya transferí" (o al menos se muestra en el panel admin).

### Panel admin
- Ruta protegida `/admin` solo para `is_admin`.
- Lista de psicólogos con estado, fecha de prueba/fin de suscripción y acciones: activar 30 días, marcar pago, suspender.
- Registro de pagos manuales y configuración de datos bancarios.

### Reglas de estado de suscripción (decisión del diseño)
- La prueba de 14 días empieza al registrarse (`trial_ends_at = now() + 14 días`).
- `trial`: acceso completo mientras `trial_ends_at > now()`. Al vencer pasa a `past_due` (se calcula al leer, no requiere job).
- `active`: acceso completo mientras `subscription_paid_until > now()`; al vencer pasa a `past_due`.
- `past_due` / `suspended`: el panel es de solo lectura para configuración y no acepta reservas nuevas; el psicólogo sí puede ver y gestionar (cancelar/completar) sus citas existentes. La página pública muestra "Temporalmente no disponible" y no permite reservar. Las citas ya confirmadas se mantienen, sus recordatorios y links de cancelación siguen funcionando.
- `suspended` solo lo activa un admin (manual).
- "Activar 30 días" suma 30 días desde `max(now(), subscription_paid_until)`, es decir, no pierde días ya pagados.

### Servicios, duración y conflictos (decisión del diseño)
- La duración pertenece al **servicio** (no a la regla de disponibilidad).
- Cada regla semanal define una ventana local (`start_time`–`end_time`). Los horarios de inicio se generan en una grilla desde `start_time` con paso igual a la duración del servicio elegido; se descartan los que terminarían después de `end_time`.
- Buffer entre sesiones: 0 minutos en el MVP (se podrá añadir por perfil después).
- No existe doble reserva por solapamiento de intervalos: la función RPC de reserva bloquea por `profile_id` (advisory lock/transacción) y verifica cualquier cita confirmada que se solape (`starts_at < nuevo_fin AND ends_at > nuevo_inicio`). La restricción de unicidad exacta por `starts_at` no basta.
- Reglas de tiempo: se puede reservar desde **2 horas** de anticipación y hasta **60 días** a futuro. El link de cancelación del paciente sirve hasta **24 horas antes** del inicio; el psicólogo puede cancelar en cualquier momento.

### Google Calendar: autoridad y disponibilidad (decisión del diseño)
- AgendaPsi es la fuente de verdad de las reservas hechas en AgendaPsi; Google Calendar es un espejo best-effort y una fuente de bloqueos externos.
- Al mostrar horarios se consulta `free/busy` de Google (timeout corto, 2 s); los eventos ocupados bloquean slots. Si la consulta falla, se muestran los slots según AgendaPsi sin bloquear la página.
- Al confirmar una reserva se repite la verificación Google con un timeout corto. Si Google responde ocupado, se rechaza el horario; si Google no responde, la reserva se crea igual (AgendaPsi no se cae por una falla de Google).
- Cada reserva confirmada crea un evento en el calendario configurado (`calendar_id`, por defecto `primary`); al cancelar o reprogramar se actualiza/elimina el evento.
- Los eventos de Google creados por el psicólogo bloquean slots y siempre tienen prioridad como ocupados.
- Las escrituras fallidas a Google se encolan en una tabla `calendar_sync_jobs` (outbox) y se reintentan; el panel muestra si hay sincronización pendiente.

### Seguridad y privacidad
- Supabase Auth con email/contraseña; contraseña ≥ 8 caracteres; verificación de correo.
- RLS en todas las tablas; la creación de reservas pasa por Edge Function con validación de input y rate limiting básico.
- Tokens de Google Calendar cifrados; nunca expuestos al cliente.
- No registrar datos clínicos: `reason` es opcional, corto, visible solo para el psicólogo.
- Páginas legales básicas: Términos y Política de Privacidad.
- ENV secrets en Vercel/Supabase; nada hardcodeado.

### Manejo de errores y casos borde
- Slugs reservados (`admin`, `api`, `login`) y únicos.
- Zonas horarias: guardar `timestamptz` y mostrar en `America/Santiago`.
- Si falla Google Calendar, la reserva se crea igual y se marca para reintentar la sincronización.
- Si falla el correo, la reserva persiste; se registra el error y se puede reenviar desde el panel.
- Cancelación de paciente: enlace con token firmado (JWT/opaco) con expiración, sin login.
- DST/feriados: no se descuentan feriados en el MVP; disponibilidad se basa en reglas semanales y bloqueos manuales.

### Testing y verificación
- Tests unitarios (Vitest) para cálculo de slots, zona horaria, validaciones y permisos.
- Tests de integración/RLS en Supabase para aislamiento entre tenants.
- E2E (Playwright) del flujo reservar → confirmación → cancelar y del flujo de suscripción.
- Verificación manual en navegador móvil antes de cada despliegue.

### Despliegue
- Repo nuevo (GitHub) con CI en GitHub Actions: lint, typecheck, test, build.
- Vercel para frontend y Supabase para backend; Resend para correos; Google Cloud OAuth para Calendar.
- Ambientes: local (Supabase local o proyecto dev) y producción.

### Métricas de éxito del piloto
- 1 consulta usando la página pública al menos 2 semanas.
- Reservas creadas sin intervención manual del psicólogo.
- Al menos 1 pago de suscripción manual registrado.

## 8. Qué queda a decisión del builder

- Estructura exacta de carpetas y librerías de UI (shadcn/ui o componentes propios).
- Estrategia de cifrado de tokens OAuth (p. ej. Supabase Vault o columna cifrada con clave de entorno).
- Si el recordatorio se implementa con `pg_cron` + Edge Function o con un cron de Vercel.
- Detalles visuales (paleta, tipografía) alineados a un estilo profesional y calmado.
- Nombre comercial final y dominio (se usa "AgendaPsi" como nombre de trabajo).
