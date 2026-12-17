# AgendaPsi MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the AgendaPsi MVP: a multi-tenant booking site for psychologists with public booking pages, Google Calendar sync, email notifications, manual-transfer subscriptions with a 14-day trial, and an admin panel.

**Architecture:** React 19 + TypeScript + Vite + Tailwind SPA. Domain rules live in pure TypeScript modules with Vitest tests. Persistence goes through a `DataSource` interface with two adapters: a demo/local adapter (localStorage, seeded) so the app works without external accounts, and a Supabase adapter backed by SQL migrations (Postgres, RLS, atomic booking RPC). Email and Google Calendar integrations are Supabase Edge Functions called when configured; in demo mode they are simulated.

**Tech Stack:** React 19, TypeScript, Vite 6, Tailwind CSS, React Router, Vitest, Testing Library, date-fns / date-fns-tz, Supabase (`@supabase/supabase-js`, SQL migrations, Edge Functions), Resend, Google Calendar API.

**Spec:** `docs/superpowers/specs/2026-12-16-agendapsi-design.md`

## Global Constraints

- UI and copy in Spanish (Chile); amounts in CLP; timezone `America/Santiago`.
- No patient accounts; no patient payment processing in the MVP.
- No clinical data beyond optional short `reason`; never shown publicly.
- Plan single: $9.900 CLP/month, 14-day trial, manual transfer activation by admin.
- Booking window: minimum 2 hours ahead, maximum 60 days ahead. Patient cancel link valid until 24 hours before start.
- Subscription states: `trial | active | past_due | suspended`; trial starts at signup; expiry computed on read; `past_due/suspended` = read-only panel + public page unavailable, existing appointments stay valid; 30-day activation extends from `max(now, subscription_paid_until)`.
- Service duration lives on the service; slots start on a grid from the availability window start; 0-minute buffer; conflicts by interval overlap with per-profile advisory lock.
- Google Calendar is best-effort mirror; AgendaPsi is source of truth. Google failure never blocks booking creation; failed writes go to `calendar_sync_jobs` retry queue.
- Never commit secrets; env vars only.

## Review Focus

- Double booking across two patients clicking the same slot: exactly one must succeed; the other gets a clear "horario ya no disponible" error.
- Timezone/DST correctness: a 09:00 slot in Santiago must display and store as 09:00 Santiago regardless of browser timezone.
- Subscription lapse mid-cycle: existing future appointments, reminders and patient cancel links keep working; no new bookings accepted.
- Google busy event overlapping a slot: slot hidden; if Google times out, the booking still succeeds when AgendaPsi is free.
- Malformed/duplicate patient submission: empty or invalid email, past time, or duplicate cancellation click must not create corrupt data or crash the page.

---

### Task 1: Project scaffold and tooling

**Files:**
- Create: `package.json`, `vite.config.ts`, `tsconfig.json`, `tsconfig.app.json`, `tsconfig.node.json`, `index.html`, `src/main.tsx`, `src/App.tsx`, `src/index.css`, `tailwind.config.js`, `postcss.config.js`, `eslint.config.js`, `vitest.config.ts`, `src/test/setup.ts`, `.gitignore`, `.env.example`, `README.md`

**Interfaces:**
- Produces: npm scripts `dev`, `build`, `lint`, `test`, `typecheck`.

- [ ] **Step 1: Scaffold Vite React-TS app and install deps** (`react`, `react-dom`, `react-router-dom`, `tailwindcss` v3 + postcss/autoprefixer, `date-fns`, `date-fns-tz`, `lucide-react`, `@supabase/supabase-js`; dev: `typescript`, `vite`, `@vitejs/plugin-react`, `vitest`, `jsdom`, `@testing-library/react`, `@testing-library/jest-dom`, `@testing-library/user-event`, `eslint`, types).
- [ ] **Step 2: Configure Tailwind, Vitest (jsdom + setup), tsconfig excluding tests from app build, `.env.example` with `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, README with run instructions.**
- [ ] **Step 3: Verify** `npm run test -- --run` passes and `npm run build` passes.
- [ ] **Step 4: Commit** `chore: scaffold AgendaPsi`.

### Task 2: Domain rules (TDD)

**Files:**
- Create: `src/domain/types.ts`, `src/domain/slots.ts`, `src/domain/availability.ts`, `src/domain/subscription.ts`, `src/domain/booking.ts`, `src/domain/slug.ts`, `src/domain/slots.test.ts`, `src/domain/availability.test.ts`, `src/domain/subscription.test.ts`, `src/domain/booking.test.ts`, `src/domain/slug.test.ts`

**Interfaces:**
- Produces:
  - `generateSlots(rules: AvailabilityRule[], date: string, durationMin: number, timeZone: string): string[]` (ISO instants).
  - `isSlotFree(slotStart: string, durationMin: number, busy: BusyInterval[]): boolean`.
  - `subscriptionState(profile: SubscriptionFields, now: Date): 'trial'|'active'|'past_due'|'suspended'` and `canAcceptBookings(state): boolean`, `trialDaysLeft(profile, now): number`, `extendPaidUntil(currentPaidUntil: string|null, now: Date, days=30): string`.
  - `validateBookingRequest(input: BookingInput, now: Date, timeZone: string): BookingValidation` (min 2h ahead, max 60 days, valid email/name, service active).
  - `canPatientCancel(startsAt: string, now: Date): boolean` (>= 24h before).
  - `normalizeSlug(raw: string): string`, `isValidSlug(slug: string): boolean`, reserved list `['admin','api','login','register','app','auth']`.
  - `rangesOverlap(aStart,aEnd,bStart,bEnd): boolean`.
- [ ] **Step 1: Write failing tests for every function** covering Review Focus items (overlap, DST/timezone 09:00 Santiago, create_appointment rules, cancel window, slug reserved).
- [ ] **Step 2: Run tests — expect failures** (`npm test -- --run src/domain`).
- [ ] **Step 3: Implement domain modules** with `date-fns-tz` conversions.
- [ ] **Step 4: Run tests — all pass**.
- [ ] **Step 5: Commit** `feat: domain rules for slots, bookings and subscriptions`.

### Task 3: Data layer: demo adapter + Supabase schema/client

**Files:**
- Create: `src/data/types.ts` (entities + `DataSource` interface), `src/data/demo.ts` (localStorage adapter + seed), `src/data/demo.test.ts`, `src/data/supabase.ts`, `src/data/index.ts`, `src/data/seed.ts`, `supabase/migrations/20261216000000_init.sql`, `supabase/seed.sql`
- Modify: `.env.example`

**Interfaces:**
- `DataSource` methods: auth (`signUp`, `signIn`, `signOut`, `getSession`), `getProfileBySlug`, `listMyProfilesOrProfile`, `updateProfile`, `listServices`, `saveService`, `deleteService`, `listAvailability`, `saveAvailability`, `listTimeOff`, `addTimeOff`, `removeTimeOff`, `listBusyForDate(profileId, from, to)` (appointments + Google busy if configured), `bookAppointment(input)` (atomic; throws `SlotTakenError`/`BookingValidationError`), `listAppointments(profileId, range?)`, `updateAppointmentStatus`, `cancelByToken(token)`, `getOutbox(profileId)`, `adminListProfiles`, `adminActivateDays(profileId, days, note)`, `adminSetStatus`, `getPlatformSettings`, `adminUpdateSettings`, `reportTransfer(profileId, note)`.
- `createDataSource(): DataSource` returns Supabase adapter if `VITE_SUPABASE_URL` + key are set, else demo.
- [ ] **Step 1: Write failing tests** for demo adapter: seed profile/slug, booking reduces slots, double booking second call throws `SlotTakenError`, cancel by token works once then invalid, admin activate 30 days extends correctly, data isolated per profile.
- [ ] **Step 2: Implement demo adapter + seed** (demo psychologist `dra-ana-perez` with services, availability Tue–Sat, empty appointments; admin login `admin@agendapsi.cl` / `admin1234`; demo psychologist `ana@agendapsi.cl` / `demo1234`).
- [ ] **Step 3: Write Supabase SQL migration**: all spec tables, RLS policies, `book_appointment` SECURITY DEFINER RPC with advisory lock + overlap check + validation, `cancel_appointment_by_token` RPC, `update_updated_at` triggers, unique slug, profiles auto-creation trigger; `supabase/seed.sql` with demo data and platform settings.
- [ ] **Step 4: Implement Supabase adapter** implementing `DataSource` via `supabase.from/rpc/functions.invoke` (booking invokes Edge Function or RPC; emails via Edge Function `notify` best-effort).
- [ ] **Step 5: Run tests and typecheck**.
- [ ] **Step 6: Commit** `feat: data layer with demo and Supabase adapters`.

### Task 4: Auth, landing, and onboarding

**Files:**
- Create: `src/context/AppContext.tsx`, `src/components/ui/*` (Button, Input, Card, Badge, Modal, Toast, Spinner), `src/pages/Landing.tsx`, `src/pages/Login.tsx`, `src/pages/Register.tsx`, `src/pages/Onboarding.tsx`, `src/components/ProtectedRoute.tsx`, `src/App.tsx` routes, tests `src/pages/Onboarding.test.tsx`, `src/context/AppContext.test.tsx`

**Interfaces:**
- Consumes: `DataSource` from Task 3, domain helpers.
- Routes: `/`, `/login`, `/register`, `/onboarding`, `/app/*`, `/admin/*`, `/:slug`.

- [ ] **Step 1: Tests** for register→onboarding creates profile with normalized slug, reserved slug rejected, login as psychologist goes to `/app`, admin goes to `/admin`.
- [ ] **Step 2: Implement AppContext** (session, profile, source), UI primitives, landing (value prop, features, pricing $9.900 + 14 días, CTA), login/register, onboarding 3 steps (perfil: nombre, slug, especialidad, bio, foto URL; servicios: nombre, duración, precio; horarios: reglas semanales). Responsive, calm professional design.
- [ ] **Step 3: Run tests, build, browser check**.
- [ ] **Step 4: Commit** `feat: auth, landing and onboarding`.

### Task 5: Public booking page

**Files:**
- Create: `src/pages/PublicBooking.tsx`, `src/components/booking/*` (ProfileHeader, ServicePicker, CalendarPicker, TimeSlotList, BookingForm, BookingConfirmation), `src/pages/CancelAppointment.tsx`, tests `src/pages/PublicBooking.test.tsx`, `src/domain/publicBooking.test.ts` if extra helpers needed.
- Modify: `src/App.tsx`

**Interfaces:**
- Consumes `DataSource.getProfileBySlug`, `listServices`, `listAvailability`, `listBusyForDate`, `bookAppointment`, `cancelByToken`; domain `generateSlots`, `isSlotFree`, `validateBookingRequest`.
- Route `/:slug`; `/cancelar/:token`.

- [ ] **Step 1: Tests**: shows profile only if subscription can accept bookings (else "Temporalmente no disponible"), renders slots in Santiago time, selects slot + service + submits form → confirmation, slot taken error message, validation errors, cancel page marks cancelled.
- [ ] **Step 2: Implement page and components** with month calendar (date buttons), dynamic slot list, patient form (nombre, email, teléfono opcional, motivo opcional), confirmation screen with payment instructions from profile and cancellation note; mobile-first.
- [ ] **Step 3: Run tests, build, browser check** with demo data.
- [ ] **Step 4: Commit** `feat: public booking page and cancellation`.

### Task 6: Psychologist dashboard

**Files:**
- Create: `src/pages/AppLayout.tsx`, `src/pages/Dashboard.tsx` (resumen + próximas citas), `src/pages/Agenda.tsx` (lista/calendario, estados, cancelar/reprogramar, bloquear horas), `src/pages/Services.tsx`, `src/pages/Availability.tsx`, `src/pages/CalendarSettings.tsx`, `src/pages/Subscription.tsx`, `src/components/app/*`, tests `src/pages/Services.test.tsx`, `src/pages/Agenda.test.tsx`, `src/pages/Subscription.test.tsx`.

**Interfaces:**
- Consumes all profile-scoped `DataSource` methods; `subscriptionState`, `trialDaysLeft`.
- Routes under `/app`: index, `agenda`, `servicios`, `horarios`, `calendario`, `suscripcion`.

- [ ] **Step 1: Tests**: service create/edit/delete validation; agenda shows appointments and cancel changes status; past_due shows read-only banner and hides service save; subscription shows days left and "Ya transferí" calls `reportTransfer`.
- [ ] **Step 2: Implement pages** with sidebar layout, banner of trial days, public page link with copy button, outbox/sync indicator on Calendar page, Google connect button (demo simulates, Supabase OAuth placeholder), read-only enforcement in past_due/suspended.
- [ ] **Step 3: Run tests, build, browser check**.
- [ ] **Step 4: Commit** `feat: psychologist dashboard`.

### Task 7: Admin panel

**Files:**
- Create: `src/pages/Admin.tsx`, `src/pages/AdminLayout.tsx`, tests `src/pages/Admin.test.tsx`.
- Routes `/admin`: index (profiles with state), pagos (register manual payment + activate 30 days), ajustes (bank details).

**Interfaces:**
- Consumes `adminListProfiles`, `adminActivateDays`, `adminSetStatus`, `getPlatformSettings`, `adminUpdateSettings`.
- [ ] **Step 1: Tests**: admin lists profiles with state; activate 30 days updates dates and records payment; non-admin blocked; settings save.
- [ ] **Step 2: Implement pages**.
- [ ] **Step 3: Run tests, build**.
- [ ] **Step 4: Commit** `feat: admin panel for manual subscriptions`.

### Task 8: Integrations and backend functions

**Files:**
- Create: `supabase/functions/notify/index.ts` (Resend emails: confirmation, psychologist notice, cancellation, transfer report, 24h reminder templates in Spanish/CLP), `supabase/functions/google-calendar/index.ts` (OAuth start/callback, free/busy query, create/update/delete event, retry outbox), `supabase/functions/reminders/index.ts` (scheduled 24h reminders + subscription expiry notices), `src/lib/calendar.ts` (pure event/date helpers), `src/lib/calendar.test.ts`, `docs/SETUP.md` (Supabase, Resend, Google Cloud, Vercel setup + env vars + cron).

**Interfaces:**
- [ ] **Step 1: Tests** for `src/lib/calendar.ts` (event payload building, reminder window selection, error fallback).
- [ ] **Step 2: Implement Edge Functions** with env secrets `RESEND_API_KEY`, `EMAIL_FROM`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `APP_URL`, `SUPABASE_SERVICE_ROLE_KEY`.
- [ ] **Step 3: Implement retry/outbox processing** and Supabase scheduled invocation docs.
- [ ] **Step 4: Run tests, commit** `feat: email and Google Calendar integrations`.

### Task 9: Polish, legal, and end-to-end verification

**Files:**
- Create: `src/pages/Legal.tsx`, `public/favicon.svg`, `e2e/booking.spec.ts` (if Playwright works in env; else manual script documented in README), `src/App.test.tsx`
- Modify: `README.md`, `docs/SETUP.md`

**Interfaces:**
- [ ] **Step 1: Add Términos and Privacidad pages**, footer links, 404 page, loading/empty states, accessible labels, focus states.
- [ ] **Step 2: Run full verification**: `npm run lint`, `npm run typecheck`, `npm test -- --run`, `npm run build`; run dev server and check demo flows in browser (public booking, cancel, onboarding, dashboard, admin) at mobile and desktop widths.
- [ ] **Step 3: Fix any issues found and re-verify**.
- [ ] **Step 4: Commit** `chore: polish, legal pages and verification`.
