# AgendaPsi

Agenda online y página de reservas para psicólogos y consultas psicológicas en Chile. Los profesionales publican sus servicios y horarios, reciben reservas con sincronización opcional con Google Calendar y recordatorios por correo, y pagan una suscripción mensual por transferencia manual. **AgendaPsi no intermedia el pago de las sesiones**: cada psicólogo cobra directo a su paciente.

## Estado del MVP

- Multi-profesional (cada psicólogo tiene su página `/:slug`).
- Página pública de reservas con perfil, servicios, calendario de cupos en `America/Santiago`, confirmación y link de cancelación.
- Panel del psicólogo: resumen, agenda, servicios, horarios, calendario (Google Calendar) y suscripción.
- Suscripción: plan único de $9.900 CLP/mes, prueba de 14 días, activación manual por transferencia y panel de administración.
- Backend de producción: Supabase (Postgres + RLS + RPCs atómicas + Edge Functions), Resend y Google Calendar API.
- **Modo demo local**: sin configurar Supabase la app funciona con datos de ejemplo persistidos en `localStorage`, incluidas las cuentas demo.

## Stack

React 19 · TypeScript · Vite 6 · Tailwind CSS 3 · React Router 6 · date-fns / date-fns-tz · Supabase JS · Vitest + Testing Library · Supabase Edge Functions (Deno) · Resend · Google Calendar API.

## Inicio rápido (modo demo)

```bash
npm install
npm run dev
```

Abre http://localhost:5173.

Cuentas demo:
| Rol | Correo | Contraseña |
|-----|--------|------------|
| Psicóloga | `ana@agendapsi.cl` | `demo1234` |
| Admin | `admin@agendapsi.cl` | `admin1234` |

Página pública demo: http://localhost:5173/dra-ana-perez

## Scripts

| Comando | Descripción |
|---------|-------------|
| `npm run dev` | Servidor de desarrollo |
| `npm test` | Tests unitarios y de UI (Vitest) |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript (`tsc -b`) |
| `npm run build` | Build de producción |

## Estructura

```
src/
  domain/        Reglas puras: cupos, zona horaria, reservas, suscripción, slugs, validaciones
  data/          DataSource, adaptador demo (localStorage) y adaptador Supabase
  context/       AppContext (sesión y perfil)
  components/    Primitivos de UI (Button, Field, Modal, Alert…)
  lib/           Formato de fechas/CLP, etiquetas, helpers de calendario
  pages/         Landing, auth, onboarding, reserva pública, cancelación, legal
  pages/app/     Panel del psicólogo (layout, resumen, agenda, servicios, horarios, calendario, suscripción)
  pages/admin/   Panel de administración (psicólogos, pagos, ajustes)
supabase/
  migrations/    Esquema, RLS, vistas públicas y RPCs
  functions/     notify (correos), google-calendar (OAuth/freebusy/outbox), reminders (cron)
  seed.sql       Datos iniciales de platform_settings
docs/
  superpowers/   Diseño y plan de implementación
  SETUP.md       Guía paso a paso de puesta en producción
```

## Reglas clave

- Zona horaria `America/Santiago`; montos en CLP; interfaz en español.
- Reserva mínima 2 horas antes, máxima 60 días a futuro; cancelación del paciente hasta 24 horas antes.
- Estados de suscripción: `trial`, `active`, `past_due`, `suspended`. En `past_due`/`suspended` el panel es de solo lectura para configuración y la página pública no acepta reservas nuevas, pero las citas ya confirmadas, recordatorios y links de cancelación siguen funcionando.
- “Activar 30 días” extiende desde `max(hoy, subscription_paid_until)`.
- La duración pertenece al servicio; los cupos se generan en grilla desde el inicio de cada ventana de disponibilidad; sin buffer en el MVP; sin doble reserva por solapamiento (advisory lock + chequeo de intervalos).
- Google Calendar es un espejo best-effort: si falla, la reserva en AgendaPsi no se bloquea y las escrituras se reintentan en `calendar_sync_jobs`.

## Puesta en producción

Sigue [`docs/SETUP.md`](./docs/SETUP.md): Supabase (migraciones + secrets + deploy de Edge Functions), cron de recordatorios, Resend, Google Cloud OAuth y Vercel (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`).

Para retomar el trabajo en otro computador (clonar, desplegar en Vercel y checklist de producción), revisa [`docs/PENDIENTES.md`](./docs/PENDIENTES.md).

## Decisiones del MVP / limitaciones conocidas

- La UI de Horarios edita una ventana por día de la semana (el modelo, RLS y la RPC `replace_availability` soportan varias ventanas; se puede ampliar la UI).
- En modo demo la conexión con Google Calendar y los correos se simulan localmente; en modo Supabase se usan Edge Functions, Resend y Google Calendar API (ver `docs/SETUP.md`).
- El rate limiting de reservas es por correo/profesional; para alto tráfico conviene añadir throttling por IP/CAPTCHA en el borde.
- Los feriados no se descuentan automáticamente; se bloquean fechas desde Agenda.
- Los tokens OAuth de Google se cifran con AES-GCM (`TOKEN_ENCRYPTION_KEY` en las Edge Functions) y nunca se exponen al cliente; las conexiones antiguas en texto plano se migran al refrescar el token o reconectar.
- El cobro de la suscripción es manual (transferencia + activación admin); no hay pasarela de pago automática ni facturación electrónica.
