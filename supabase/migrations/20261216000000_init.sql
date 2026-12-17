-- AgendaPsi MVP schema, RLS and RPCs
-- Zona horaria de negocio: America/Santiago

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'
  );
$$;
grant execute on function public.is_admin() to authenticated;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  role text not null default 'psychologist' check (role in ('psychologist', 'admin')),
  slug text,
  full_name text not null default '',
  specialty text not null default '',
  bio text not null default '',
  city text not null default '',
  modality text not null default '',
  photo_url text,
  payment_instructions text,
  plan_status text not null default 'trial' check (plan_status in ('trial', 'active', 'suspended')),
  trial_ends_at timestamptz not null default (now() + interval '14 days'),
  subscription_paid_until timestamptz,
  transfer_reported_at timestamptz,
  transfer_note text,
  onboarded boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_slug_format check (
    slug is null or (
      char_length(slug) between 3 and 50
      and slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
      and slug not in ('admin','api','login','register','app','auth','onboarding','cancelar','legal','supabase','assets')
    )
  )
);
create unique index profiles_slug_unique on public.profiles (slug) where slug is not null;
create trigger profiles_updated_at before update on public.profiles for each row execute function public.set_updated_at();

create table public.services (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  duration_min integer not null check (duration_min between 10 and 240),
  price_clp integer not null check (price_clp >= 0 and price_clp <= 1000000),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index services_profile_idx on public.services(profile_id);

create table public.availability_rules (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  start_time time not null,
  end_time time not null,
  check (end_time > start_time)
);
create index availability_profile_idx on public.availability_rules(profile_id);

create table public.time_off (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  reason text,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index time_off_profile_idx on public.time_off(profile_id);

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  service_id uuid references public.services(id) on delete set null,
  service_name text not null,
  duration_min integer not null check (duration_min between 10 and 240),
  price_clp integer not null check (price_clp >= 0),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  patient_name text not null,
  patient_email text not null,
  patient_phone text,
  reason text,
  status text not null default 'confirmed' check (status in ('confirmed','cancelled','completed','no_show')),
  cancel_token uuid not null default gen_random_uuid() unique,
  google_event_id text,
  reminder_sent_at timestamptz,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index appointments_profile_start_idx on public.appointments(profile_id, starts_at);
create index appointments_reminder_idx on public.appointments(status, starts_at) where reminder_sent_at is null;

create table public.calendar_connections (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  connected boolean not null default false,
  calendar_id text not null default 'primary',
  email text,
  access_token text,
  refresh_token text,
  token_expires_at timestamptz,
  connected_at timestamptz,
  last_sync_at timestamptz
);

create table public.calendar_sync_jobs (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  appointment_id uuid references public.appointments(id) on delete cascade,
  action text not null check (action in ('create','update','delete')),
  attempts integer not null default 0,
  last_error text,
  run_after timestamptz not null default now(),
  done_at timestamptz,
  created_at timestamptz not null default now()
);
create index calendar_sync_jobs_pending_idx on public.calendar_sync_jobs(profile_id) where done_at is null;

create table public.subscription_payments (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  amount_clp integer not null check (amount_clp >= 0),
  paid_at timestamptz not null default now(),
  period_from timestamptz not null,
  period_to timestamptz not null,
  note text,
  confirmed_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);
create index subscription_payments_profile_idx on public.subscription_payments(profile_id, paid_at desc);

create table public.platform_settings (
  id integer primary key default 1 check (id = 1),
  bank_name text not null default '',
  account_type text not null default '',
  account_number text not null default '',
  holder_name text not null default '',
  holder_rut text not null default '',
  holder_email text not null default '',
  transfer_note text not null default '',
  updated_at timestamptz not null default now()
);
create trigger platform_settings_updated_at before update on public.platform_settings for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- New auth user -> profile
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  insert into public.profiles (id, email, role, slug, full_name, plan_status, trial_ends_at)
  values (
    new.id,
    coalesce(new.email, ''),
    'psychologist',
    'psicologo-' || substr(replace(new.id::text, '-', ''), 1, 12),
    coalesce(meta->>'full_name', ''),
    'trial',
    now() + interval '14 days'
  );
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Public view (safe columns only)
-- ---------------------------------------------------------------------------
create or replace view public.public_profiles as
select id, slug, full_name, specialty, bio, city, modality, photo_url, payment_instructions,
       plan_status, trial_ends_at, subscription_paid_until, onboarded, created_at, updated_at
from public.profiles
where role = 'psychologist' and onboarded = true;

grant select on public.public_profiles to anon, authenticated;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.services enable row level security;
alter table public.availability_rules enable row level security;
alter table public.time_off enable row level security;
alter table public.appointments enable row level security;
alter table public.calendar_connections enable row level security;
alter table public.calendar_sync_jobs enable row level security;
alter table public.subscription_payments enable row level security;
alter table public.platform_settings enable row level security;

create policy profiles_select on public.profiles for select using (id = auth.uid() or public.is_admin());
create policy profiles_update on public.profiles for update using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());

create policy services_select on public.services for select using (active = true or profile_id = auth.uid() or public.is_admin());
create policy services_insert on public.services for insert with check (profile_id = auth.uid());
create policy services_update on public.services for update using (profile_id = auth.uid()) with check (profile_id = auth.uid());
create policy services_delete on public.services for delete using (profile_id = auth.uid());

create policy availability_select on public.availability_rules for select using (true);
create policy availability_insert on public.availability_rules for insert with check (profile_id = auth.uid());
create policy availability_update on public.availability_rules for update using (profile_id = auth.uid()) with check (profile_id = auth.uid());
create policy availability_delete on public.availability_rules for delete using (profile_id = auth.uid());

create policy time_off_select on public.time_off for select using (profile_id = auth.uid() or public.is_admin());
create policy time_off_insert on public.time_off for insert with check (profile_id = auth.uid());
create policy time_off_update on public.time_off for update using (profile_id = auth.uid()) with check (profile_id = auth.uid());
create policy time_off_delete on public.time_off for delete using (profile_id = auth.uid());

create policy appointments_select on public.appointments for select using (profile_id = auth.uid() or public.is_admin());
create policy appointments_update on public.appointments for update using (profile_id = auth.uid() or public.is_admin())
  with check (profile_id = auth.uid() or public.is_admin());

create policy calendar_conn_owner on public.calendar_connections for all using (profile_id = auth.uid()) with check (profile_id = auth.uid());
create policy calendar_jobs_owner on public.calendar_sync_jobs for all using (profile_id = auth.uid()) with check (profile_id = auth.uid());

create policy payments_select on public.subscription_payments for select using (profile_id = auth.uid() or public.is_admin());
create policy payments_insert_admin on public.subscription_payments for insert with check (public.is_admin());

create policy settings_select on public.platform_settings for select using (auth.uid() is not null);
create policy settings_update_admin on public.platform_settings for update using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- RPC: busy intervals for public booking page
-- ---------------------------------------------------------------------------
create or replace function public.get_busy_intervals(
  p_profile_id uuid,
  p_from timestamptz,
  p_to timestamptz
) returns table (starts_at timestamptz, ends_at timestamptz, source text)
language sql stable security definer set search_path = public as $$
  select a.starts_at, a.ends_at, 'appointment'::text
  from public.appointments a
  where a.profile_id = p_profile_id and a.status = 'confirmed'
    and a.starts_at < p_to and a.ends_at > p_from
  union all
  select t.starts_at, t.ends_at, 'time_off'::text
  from public.time_off t
  where t.profile_id = p_profile_id and t.starts_at < p_to and t.ends_at > p_from;
$$;
grant execute on function public.get_busy_intervals(uuid, timestamptz, timestamptz) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- RPC: book appointment (atomic, public)
-- ---------------------------------------------------------------------------
create or replace function public.book_appointment(
  p_slug text,
  p_service_id uuid,
  p_starts_at timestamptz,
  p_patient_name text,
  p_patient_email text,
  p_patient_phone text default null,
  p_reason text default null
) returns public.appointments
language plpgsql security definer set search_path = public as $$
declare
  v_profile public.profiles%rowtype;
  v_service public.services%rowtype;
  v_local timestamp;
  v_local_time time;
  v_dow integer;
  v_rule record;
  v_ok boolean := false;
  v_ends_at timestamptz;
  v_appt public.appointments%rowtype;
begin
  if p_starts_at is null or p_starts_at < now() + interval '2 hours' or p_starts_at > now() + interval '60 days' then
    raise exception 'VALIDATION:Debes reservar con al menos 2 horas de anticipación y como máximo 60 días.';
  end if;
  if char_length(trim(coalesce(p_patient_name, ''))) < 2 then
    raise exception 'VALIDATION:Ingresa tu nombre completo.';
  end if;
  if p_patient_email is null or p_patient_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    raise exception 'VALIDATION:Ingresa un correo electrónico válido.';
  end if;
  if char_length(coalesce(p_reason, '')) > 300 then
    raise exception 'VALIDATION:El motivo no puede superar los 300 caracteres.';
  end if;

  select * into v_profile from public.profiles
  where slug = p_slug and role = 'psychologist' and onboarded = true;
  if not found then
    raise exception 'VALIDATION:La página de reservas no existe.';
  end if;
  if v_profile.plan_status = 'suspended'
     or not (
       (v_profile.plan_status = 'trial' and v_profile.trial_ends_at > now())
       or (v_profile.plan_status = 'active' and v_profile.subscription_paid_until > now())
     ) then
    raise exception 'SUBSCRIPTION_UNAVAILABLE:Esta agenda no está recibiendo reservas por el momento.';
  end if;

  select * into v_service from public.services
  where id = p_service_id and profile_id = v_profile.id and active = true;
  if not found then
    raise exception 'VALIDATION:El servicio seleccionado no está disponible.';
  end if;

  v_local := p_starts_at at time zone 'America/Santiago';
  v_local_time := v_local::time;
  v_dow := extract(dow from v_local)::integer;
  for v_rule in
    select start_time, end_time from public.availability_rules
    where profile_id = v_profile.id and weekday = v_dow
  loop
    if v_local_time >= v_rule.start_time
       and (v_local_time + make_interval(mins => v_service.duration_min))::time <= v_rule.end_time
       and mod(extract(epoch from (v_local_time - v_rule.start_time))::bigint, (v_service.duration_min * 60)::bigint) = 0 then
      v_ok := true;
    end if;
  end loop;
  if not v_ok then
    raise exception 'VALIDATION:El horario seleccionado no está disponible.';
  end if;

  v_ends_at := p_starts_at + make_interval(mins => v_service.duration_min);

  perform pg_advisory_xact_lock(hashtext(v_profile.id::text));

  if exists (
      select 1 from public.appointments
      where profile_id = v_profile.id and status = 'confirmed'
        and starts_at < v_ends_at and ends_at > p_starts_at
    ) or exists (
      select 1 from public.time_off
      where profile_id = v_profile.id
        and starts_at < v_ends_at and ends_at > p_starts_at
    ) then
    raise exception 'SLOT_TAKEN:Ese horario ya no está disponible. Elige otro, por favor.';
  end if;

  insert into public.appointments (
    profile_id, service_id, service_name, duration_min, price_clp,
    starts_at, ends_at, patient_name, patient_email, patient_phone, reason
  ) values (
    v_profile.id, v_service.id, v_service.name, v_service.duration_min, v_service.price_clp,
    p_starts_at, v_ends_at, trim(p_patient_name), lower(trim(p_patient_email)),
    nullif(trim(coalesce(p_patient_phone, '')), ''), nullif(trim(coalesce(p_reason, '')), '')
  ) returning * into v_appt;

  return v_appt;
end;
$$;
grant execute on function public.book_appointment(text, uuid, timestamptz, text, text, text, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- RPC: public cancel / lookup by token
-- ---------------------------------------------------------------------------
create or replace function public.get_appointment_by_token(p_token uuid)
returns setof public.appointments
language sql stable security definer set search_path = public as $$
  select * from public.appointments where cancel_token = p_token;
$$;
grant execute on function public.get_appointment_by_token(uuid) to anon, authenticated;

create or replace function public.cancel_appointment_by_token(p_token uuid)
returns public.appointments
language plpgsql security definer set search_path = public as $$
declare
  v_appt public.appointments%rowtype;
begin
  select * into v_appt from public.appointments where cancel_token = p_token;
  if not found then
    raise exception 'VALIDATION:El enlace de cancelación no es válido.';
  end if;
  if v_appt.status <> 'confirmed' then
    raise exception 'VALIDATION:Esta cita ya no se puede cancelar.';
  end if;
  if v_appt.starts_at - now() < interval '24 hours' then
    raise exception 'VALIDATION:Ya no es posible cancelar en línea (faltan menos de 24 horas). Contáctate directamente con el profesional.';
  end if;
  update public.appointments set status = 'cancelled' where id = v_appt.id returning * into v_appt;
  return v_appt;
end;
$$;
grant execute on function public.cancel_appointment_by_token(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- RPC: reschedule (owner psychologist)
-- ---------------------------------------------------------------------------
create or replace function public.reschedule_appointment(
  p_appointment_id uuid,
  p_new_starts_at timestamptz
) returns public.appointments
language plpgsql security definer set search_path = public as $$
declare
  v_appt public.appointments%rowtype;
  v_local timestamp;
  v_local_time time;
  v_dow integer;
  v_rule record;
  v_ok boolean := false;
  v_ends_at timestamptz;
begin
  select * into v_appt from public.appointments where id = p_appointment_id;
  if not found then
    raise exception 'VALIDATION:Cita no encontrada.';
  end if;
  if v_appt.profile_id <> auth.uid() then
    raise exception 'PERMISSION:No tienes permiso para reprogramar esta cita.';
  end if;
  if v_appt.status <> 'confirmed' then
    raise exception 'VALIDATION:Solo se pueden reprogramar citas confirmadas.';
  end if;
  if p_new_starts_at < now() + interval '2 hours' or p_new_starts_at > now() + interval '60 days' then
    raise exception 'VALIDATION:Debes reprogramar con al menos 2 horas de anticipación y como máximo 60 días.';
  end if;

  v_local := p_new_starts_at at time zone 'America/Santiago';
  v_local_time := v_local::time;
  v_dow := extract(dow from v_local)::integer;
  for v_rule in
    select start_time, end_time from public.availability_rules
    where profile_id = v_appt.profile_id and weekday = v_dow
  loop
    if v_local_time >= v_rule.start_time
       and (v_local_time + make_interval(mins => v_appt.duration_min))::time <= v_rule.end_time
       and mod(extract(epoch from (v_local_time - v_rule.start_time))::bigint, (v_appt.duration_min * 60)::bigint) = 0 then
      v_ok := true;
    end if;
  end loop;
  if not v_ok then
    raise exception 'VALIDATION:El horario elegido no está dentro de tu disponibilidad.';
  end if;

  v_ends_at := p_new_starts_at + make_interval(mins => v_appt.duration_min);
  perform pg_advisory_xact_lock(hashtext(v_appt.profile_id::text));

  if exists (
      select 1 from public.appointments
      where profile_id = v_appt.profile_id and status = 'confirmed' and id <> v_appt.id
        and starts_at < v_ends_at and ends_at > p_new_starts_at
    ) or exists (
      select 1 from public.time_off
      where profile_id = v_appt.profile_id
        and starts_at < v_ends_at and ends_at > p_new_starts_at
    ) then
    raise exception 'SLOT_TAKEN:Ese horario ya no está disponible. Elige otro, por favor.';
  end if;

  update public.appointments
  set starts_at = p_new_starts_at, ends_at = v_ends_at
  where id = v_appt.id
  returning * into v_appt;
  return v_appt;
end;
$$;
grant execute on function public.reschedule_appointment(uuid, timestamptz) to authenticated;

-- ---------------------------------------------------------------------------
-- RPC: admin activates days / sets status
-- ---------------------------------------------------------------------------
create or replace function public.admin_activate_days(
  p_profile_id uuid,
  p_days integer default 30,
  p_note text default ''
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_profile public.profiles%rowtype;
  v_payment public.subscription_payments%rowtype;
  v_base timestamptz;
  v_until timestamptz;
begin
  if not public.is_admin() then
    raise exception 'PERMISSION:Solo el administrador puede activar suscripciones.';
  end if;
  select * into v_profile from public.profiles where id = p_profile_id and role = 'psychologist';
  if not found then
    raise exception 'VALIDATION:Psicólogo no encontrado.';
  end if;
  v_base := greatest(coalesce(v_profile.subscription_paid_until, now()), now());
  v_until := v_base + make_interval(days => p_days);
  update public.profiles
  set plan_status = 'active', subscription_paid_until = v_until, transfer_reported_at = null, transfer_note = null
  where id = v_profile.id
  returning * into v_profile;

  insert into public.subscription_payments (profile_id, amount_clp, paid_at, period_from, period_to, note, confirmed_by)
  values (v_profile.id, 9900, now(), v_base, v_until, nullif(trim(coalesce(p_note, '')), ''), auth.uid())
  returning * into v_payment;

  return jsonb_build_object('profile', to_jsonb(v_profile), 'payment', to_jsonb(v_payment));
end;
$$;
grant execute on function public.admin_activate_days(uuid, integer, text) to authenticated;

create or replace function public.admin_set_status(
  p_profile_id uuid,
  p_status text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_profile public.profiles%rowtype;
begin
  if not public.is_admin() then
    raise exception 'PERMISSION:Solo el administrador puede cambiar estados.';
  end if;
  select * into v_profile from public.profiles where id = p_profile_id and role = 'psychologist';
  if not found then
    raise exception 'VALIDATION:Psicólogo no encontrado.';
  end if;
  if p_status = 'suspended' then
    update public.profiles set plan_status = 'suspended' where id = v_profile.id returning * into v_profile;
  elsif p_status = 'trial' then
    update public.profiles
    set plan_status = 'trial', trial_ends_at = now() + interval '14 days', subscription_paid_until = null
    where id = v_profile.id returning * into v_profile;
  elsif p_status = 'active' then
    update public.profiles
    set plan_status = 'active',
        subscription_paid_until = case
          when subscription_paid_until is not null and subscription_paid_until > now() then subscription_paid_until
          else now() + interval '30 days'
        end
    where id = v_profile.id returning * into v_profile;
  else
    raise exception 'VALIDATION:Estado inválido.';
  end if;
  return to_jsonb(v_profile);
end;
$$;
grant execute on function public.admin_set_status(uuid, text) to authenticated;
