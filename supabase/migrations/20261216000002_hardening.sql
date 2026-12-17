-- AgendaPsi hardening migration (fix pass from final review)
-- Covers: privilege escalation, subscription read-only enforcement, atomic availability,
-- Google Calendar outbox triggers, OAuth token secrecy, SQL duration math, rate limiting,
-- reschedule reminder reset, and subscription expiry notices.

-- ---------------------------------------------------------------------------
-- Columns for notice dedupe
-- ---------------------------------------------------------------------------
alter table public.profiles add column if not exists trial_notice_sent_at timestamptz;
alter table public.profiles add column if not exists paid_notice_sent_at timestamptz;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.can_manage(p_profile_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = p_profile_id
      and p.plan_status <> 'suspended'
      and (
        (p.plan_status = 'trial' and p.trial_ends_at > now())
        or (p.plan_status = 'active' and p.subscription_paid_until > now())
      )
  );
$$;
grant execute on function public.can_manage(uuid) to authenticated, anon;

-- ---------------------------------------------------------------------------
-- Notification dedupe (service role only; no RLS policies)
-- ---------------------------------------------------------------------------
create table if not exists public.notification_log (
  id bigserial primary key,
  dedupe_key text not null unique,
  created_at timestamptz not null default now()
);
alter table public.notification_log enable row level security;

-- ---------------------------------------------------------------------------
-- Profiles: prevent privilege/plan escalation by the owner
-- ---------------------------------------------------------------------------
create or replace function public.protect_profile_columns()
returns trigger language plpgsql as $$
begin
  if current_user in ('postgres', 'supabase_admin', 'service_role') or public.is_admin() then
    return new;
  end if;
  if new.role is distinct from old.role
     or new.plan_status is distinct from old.plan_status
     or new.trial_ends_at is distinct from old.trial_ends_at
     or new.subscription_paid_until is distinct from old.subscription_paid_until
     or new.trial_notice_sent_at is distinct from old.trial_notice_sent_at
     or new.paid_notice_sent_at is distinct from old.paid_notice_sent_at
     or new.email is distinct from old.email
     or new.id is distinct from old.id then
    raise exception 'PERMISSION:No puedes modificar campos protegidos de tu perfil.';
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_protect_columns on public.profiles;
create trigger profiles_protect_columns
before update on public.profiles
for each row execute function public.protect_profile_columns();

revoke update on public.profiles from authenticated, anon;
grant update (slug, full_name, specialty, bio, city, modality, photo_url, payment_instructions, onboarded, transfer_reported_at, transfer_note)
  on public.profiles to authenticated;

-- ---------------------------------------------------------------------------
-- RLS: enforce subscription read-only for configuration tables
-- ---------------------------------------------------------------------------
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update
  using ((id = auth.uid() and (public.can_manage(id) or public.is_admin())) or public.is_admin())
  with check ((id = auth.uid() and (public.can_manage(id) or public.is_admin())) or public.is_admin());

drop policy if exists services_insert on public.services;
create policy services_insert on public.services for insert
  with check (profile_id = auth.uid() and (public.can_manage(profile_id) or public.is_admin()));
drop policy if exists services_update on public.services;
create policy services_update on public.services for update
  using (profile_id = auth.uid() and (public.can_manage(profile_id) or public.is_admin()))
  with check (profile_id = auth.uid() and (public.can_manage(profile_id) or public.is_admin()));
drop policy if exists services_delete on public.services;
create policy services_delete on public.services for delete
  using (profile_id = auth.uid() and (public.can_manage(profile_id) or public.is_admin()));

drop policy if exists availability_insert on public.availability_rules;
create policy availability_insert on public.availability_rules for insert
  with check (profile_id = auth.uid() and (public.can_manage(profile_id) or public.is_admin()));
drop policy if exists availability_update on public.availability_rules;
create policy availability_update on public.availability_rules for update
  using (profile_id = auth.uid() and (public.can_manage(profile_id) or public.is_admin()))
  with check (profile_id = auth.uid() and (public.can_manage(profile_id) or public.is_admin()));
drop policy if exists availability_delete on public.availability_rules;
create policy availability_delete on public.availability_rules for delete
  using (profile_id = auth.uid() and (public.can_manage(profile_id) or public.is_admin()));

drop policy if exists time_off_insert on public.time_off;
create policy time_off_insert on public.time_off for insert
  with check (profile_id = auth.uid() and (public.can_manage(profile_id) or public.is_admin()));
drop policy if exists time_off_update on public.time_off;
create policy time_off_update on public.time_off for update
  using (profile_id = auth.uid() and (public.can_manage(profile_id) or public.is_admin()))
  with check (profile_id = auth.uid() and (public.can_manage(profile_id) or public.is_admin()));
drop policy if exists time_off_delete on public.time_off;
create policy time_off_delete on public.time_off for delete
  using (profile_id = auth.uid() and (public.can_manage(profile_id) or public.is_admin()));

-- ---------------------------------------------------------------------------
-- Calendar connections: tokens never readable/writable by clients
-- ---------------------------------------------------------------------------
drop policy if exists calendar_conn_owner on public.calendar_connections;
drop policy if exists calendar_conn_select on public.calendar_connections;
create policy calendar_conn_select on public.calendar_connections for select
  using (profile_id = auth.uid());
revoke all on public.calendar_connections from authenticated, anon;
grant select (profile_id, connected, calendar_id, email, connected_at, last_sync_at)
  on public.calendar_connections to authenticated;

-- ---------------------------------------------------------------------------
-- Atomic availability replacement RPC
-- ---------------------------------------------------------------------------
create or replace function public.replace_availability(p_rules jsonb)
returns setof public.availability_rules
language plpgsql security definer set search_path = public as $$
declare
  v_profile_id uuid := auth.uid();
  v_rule jsonb;
  v_prev jsonb;
  v_start time;
  v_end time;
begin
  if v_profile_id is null then
    raise exception 'PERMISSION:Inicia sesión para continuar.';
  end if;
  if not (public.can_manage(v_profile_id) or public.is_admin()) then
    raise exception 'PERMISSION:Tu cuenta está en modo solo lectura.';
  end if;
  if p_rules is null or jsonb_typeof(p_rules) <> 'array' then
    raise exception 'VALIDATION:Formato de horarios inválido.';
  end if;
  if jsonb_array_length(p_rules) > 40 then
    raise exception 'VALIDATION:Demasiadas ventanas de disponibilidad.';
  end if;

  for v_rule in select * from jsonb_array_elements(p_rules) loop
    if (v_rule->>'weekday') is null or (v_rule->>'weekday') !~ '^[0-6]$' then
      raise exception 'VALIDATION:Día de la semana inválido.';
    end if;
    begin
      v_start := (v_rule->>'start')::time;
      v_end := (v_rule->>'end')::time;
    exception when others then
      raise exception 'VALIDATION:Usa el formato HH:mm para las horas.';
    end;
    if v_end <= v_start then
      raise exception 'VALIDATION:La hora de término debe ser posterior al inicio.';
    end if;
  end loop;

  for v_rule in select * from jsonb_array_elements(p_rules) loop
    for v_prev in select * from jsonb_array_elements(p_rules) loop
      if (v_rule->>'weekday') = (v_prev->>'weekday')
         and v_rule <> v_prev
         and (v_rule->>'start')::time < (v_prev->>'end')::time
         and (v_prev->>'start')::time < (v_rule->>'end')::time then
        raise exception 'VALIDATION:Las ventanas de disponibilidad se solapan el mismo día.';
      end if;
    end loop;
  end loop;

  delete from public.availability_rules where profile_id = v_profile_id;
  insert into public.availability_rules (profile_id, weekday, start_time, end_time)
  select v_profile_id, (r->>'weekday')::int, (r->>'start')::time, (r->>'end')::time
  from jsonb_array_elements(p_rules) as r;

  return query
    select * from public.availability_rules
    where profile_id = v_profile_id
    order by weekday, start_time;
end;
$$;
grant execute on function public.replace_availability(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- RPC: book appointment (fixed duration math, input limits, rate limits)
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
  v_local_secs integer;
  v_start_secs integer;
  v_end_secs integer;
  v_dow integer;
  v_rule record;
  v_ok boolean := false;
  v_ends_at timestamptz;
  v_appt public.appointments%rowtype;
  v_email text := lower(trim(coalesce(p_patient_email, '')));
begin
  if p_starts_at is null or p_starts_at < now() + interval '2 hours' or p_starts_at > now() + interval '60 days' then
    raise exception 'VALIDATION:Debes reservar con al menos 2 horas de anticipación y como máximo 60 días.';
  end if;
  if char_length(trim(coalesce(p_patient_name, ''))) < 2 then
    raise exception 'VALIDATION:Ingresa tu nombre completo.';
  end if;
  if char_length(trim(coalesce(p_patient_name, ''))) > 100 then
    raise exception 'VALIDATION:El nombre es demasiado largo.';
  end if;
  if v_email is null or v_email = '' or char_length(v_email) > 254 or v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    raise exception 'VALIDATION:Ingresa un correo electrónico válido.';
  end if;
  if char_length(coalesce(p_patient_phone, '')) > 30 then
    raise exception 'VALIDATION:El teléfono es demasiado largo.';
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
  v_local_secs := extract(hour from v_local_time)::int * 3600 + extract(minute from v_local_time)::int * 60 + extract(second from v_local_time)::int;
  v_dow := extract(dow from v_local)::integer;
  for v_rule in
    select start_time, end_time from public.availability_rules
    where profile_id = v_profile.id and weekday = v_dow
  loop
    v_start_secs := extract(hour from v_rule.start_time)::int * 3600 + extract(minute from v_rule.start_time)::int * 60 + extract(second from v_rule.start_time)::int;
    v_end_secs := extract(hour from v_rule.end_time)::int * 3600 + extract(minute from v_rule.end_time)::int * 60 + extract(second from v_rule.end_time)::int;
    if v_local_secs >= v_start_secs
       and v_local_secs + v_service.duration_min * 60 <= v_end_secs
       and mod(v_local_secs - v_start_secs, v_service.duration_min * 60) = 0 then
      v_ok := true;
    end if;
  end loop;
  if not v_ok then
    raise exception 'VALIDATION:El horario seleccionado no está disponible.';
  end if;

  v_ends_at := p_starts_at + make_interval(mins => v_service.duration_min);
  perform pg_advisory_xact_lock(hashtext(v_profile.id::text));

  -- Rate limiting básico anti-abuso
  if (select count(*) from public.appointments
      where profile_id = v_profile.id and lower(patient_email) = v_email
        and created_at > now() - interval '24 hours') >= 5 then
    raise exception 'VALIDATION:Demasiadas reservas recientes desde este correo. Intenta nuevamente más tarde.';
  end if;
  if (select count(*) from public.appointments
      where profile_id = v_profile.id and status = 'confirmed' and starts_at > now()
        and lower(patient_email) = v_email) >= 3 then
    raise exception 'VALIDATION:Ya tienes varias reservas próximas con este profesional. Cancela una antes de reservar otra.';
  end if;
  if (select count(*) from public.appointments
      where profile_id = v_profile.id and created_at > now() - interval '10 minutes') >= 20 then
    raise exception 'VALIDATION:Demasiadas solicitudes de reserva en este momento. Intenta en unos minutos.';
  end if;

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
    p_starts_at, v_ends_at, trim(p_patient_name), v_email,
    nullif(trim(coalesce(p_patient_phone, '')), ''), nullif(trim(coalesce(p_reason, '')), '')
  ) returning * into v_appt;

  return v_appt;
end;
$$;
grant execute on function public.book_appointment(text, uuid, timestamptz, text, text, text, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- RPC: reschedule (fixed duration math, reset reminder, keeps outbox trigger)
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
  v_local_secs integer;
  v_start_secs integer;
  v_end_secs integer;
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
  if not public.can_manage(v_appt.profile_id) then
    raise exception 'PERMISSION:Tu cuenta está en modo solo lectura.';
  end if;
  if v_appt.status <> 'confirmed' then
    raise exception 'VALIDATION:Solo se pueden reprogramar citas confirmadas.';
  end if;
  if p_new_starts_at < now() + interval '2 hours' or p_new_starts_at > now() + interval '60 days' then
    raise exception 'VALIDATION:Debes reprogramar con al menos 2 horas de anticipación y como máximo 60 días.';
  end if;

  v_local := p_new_starts_at at time zone 'America/Santiago';
  v_local_time := v_local::time;
  v_local_secs := extract(hour from v_local_time)::int * 3600 + extract(minute from v_local_time)::int * 60 + extract(second from v_local_time)::int;
  v_dow := extract(dow from v_local)::integer;
  for v_rule in
    select start_time, end_time from public.availability_rules
    where profile_id = v_appt.profile_id and weekday = v_dow
  loop
    v_start_secs := extract(hour from v_rule.start_time)::int * 3600 + extract(minute from v_rule.start_time)::int * 60 + extract(second from v_rule.start_time)::int;
    v_end_secs := extract(hour from v_rule.end_time)::int * 3600 + extract(minute from v_rule.end_time)::int * 60 + extract(second from v_rule.end_time)::int;
    if v_local_secs >= v_start_secs
       and v_local_secs + v_appt.duration_min * 60 <= v_end_secs
       and mod(v_local_secs - v_start_secs, v_appt.duration_min * 60) = 0 then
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
  set starts_at = p_new_starts_at, ends_at = v_ends_at, reminder_sent_at = null
  where id = v_appt.id
  returning * into v_appt;
  return v_appt;
end;
$$;
grant execute on function public.reschedule_appointment(uuid, timestamptz) to authenticated;

-- ---------------------------------------------------------------------------
-- RPC: report transfer (allowed even when the account is past_due/read-only)
-- ---------------------------------------------------------------------------
create or replace function public.report_transfer(p_note text default '')
returns public.profiles
language plpgsql security definer set search_path = public as $$
declare
  v_profile public.profiles%rowtype;
begin
  if auth.uid() is null then
    raise exception 'PERMISSION:Inicia sesión para continuar.';
  end if;
  update public.profiles
  set transfer_reported_at = now(),
      transfer_note = left(trim(coalesce(p_note, '')), 500)
  where id = auth.uid() and role = 'psychologist'
  returning * into v_profile;
  if not found then
    raise exception 'VALIDATION:Perfil no encontrado.';
  end if;
  return v_profile;
end;
$$;
grant execute on function public.report_transfer(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Google Calendar outbox: atomic enqueue trigger on appointments
-- ---------------------------------------------------------------------------
create or replace function public.enqueue_calendar_sync()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_connected boolean;
begin
  select connected into v_connected from public.calendar_connections where profile_id = new.profile_id;
  if not coalesce(v_connected, false) then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.status = 'confirmed' then
      insert into public.calendar_sync_jobs (profile_id, appointment_id, action)
      values (new.profile_id, new.id, 'create');
    end if;
  elsif tg_op = 'UPDATE' then
    if old.status = 'confirmed' and new.status = 'cancelled' then
      insert into public.calendar_sync_jobs (profile_id, appointment_id, action)
      values (new.profile_id, new.id, 'delete');
    elsif new.status = 'confirmed' and old.status = 'confirmed' and (
      new.starts_at is distinct from old.starts_at
      or new.ends_at is distinct from old.ends_at
      or new.service_name is distinct from old.service_name
      or new.patient_name is distinct from old.patient_name
      or new.patient_email is distinct from old.patient_email
      or new.patient_phone is distinct from old.patient_phone
      or new.reason is distinct from old.reason
    ) then
      insert into public.calendar_sync_jobs (profile_id, appointment_id, action)
      values (new.profile_id, new.id, 'update');
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists appointments_calendar_sync on public.appointments;
create trigger appointments_calendar_sync
after insert or update of status, starts_at, ends_at, service_name, patient_name, patient_email, patient_phone, reason
on public.appointments
for each row execute function public.enqueue_calendar_sync();

-- ---------------------------------------------------------------------------
-- Admin RPCs: row lock and notice flag resets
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
  select * into v_profile from public.profiles where id = p_profile_id and role = 'psychologist' for update;
  if not found then
    raise exception 'VALIDATION:Psicólogo no encontrado.';
  end if;
  v_base := greatest(coalesce(v_profile.subscription_paid_until, now()), now());
  v_until := v_base + make_interval(days => p_days);
  update public.profiles
  set plan_status = 'active',
      subscription_paid_until = v_until,
      transfer_reported_at = null,
      transfer_note = null,
      trial_notice_sent_at = null,
      paid_notice_sent_at = null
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
  select * into v_profile from public.profiles where id = p_profile_id and role = 'psychologist' for update;
  if not found then
    raise exception 'VALIDATION:Psicólogo no encontrado.';
  end if;
  if p_status = 'suspended' then
    update public.profiles set plan_status = 'suspended' where id = v_profile.id returning * into v_profile;
  elsif p_status = 'trial' then
    update public.profiles
    set plan_status = 'trial',
        trial_ends_at = now() + interval '14 days',
        subscription_paid_until = null,
        trial_notice_sent_at = null,
        paid_notice_sent_at = null
    where id = v_profile.id returning * into v_profile;
  elsif p_status = 'active' then
    update public.profiles
    set plan_status = 'active',
        subscription_paid_until = case
          when subscription_paid_until is not null and subscription_paid_until > now() then subscription_paid_until
          else now() + interval '30 days'
        end,
        trial_notice_sent_at = null,
        paid_notice_sent_at = null
    where id = v_profile.id returning * into v_profile;
  else
    raise exception 'VALIDATION:Estado inválido.';
  end if;
  return to_jsonb(v_profile);
end;
$$;
grant execute on function public.admin_set_status(uuid, text) to authenticated;
