import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { slotMatchesAvailability } from '../domain/slots';
import { validateBookingRequest } from '../domain/booking';
import { normalizeSlug, isValidSlug } from '../domain/slug';
import { extendPaidUntil } from '../domain/subscription';
import { validateAvailabilityRules, validateServiceInput, validateTimeOffRange } from '../domain/availability';
import type { AvailabilityRule, BookingInput, BusyInterval, ServiceInput, StoredPlanStatus, TimeOffInput } from '../domain/types';
import {
  AuthError,
  BookingValidationError,
  NotFoundError,
  PermissionError,
  SlotTakenError,
  SubscriptionUnavailableError,
} from './errors';
import type {
  Appointment,
  AppointmentStatus,
  AuthApi,
  CalendarConnection,
  DataSource,
  Payment,
  PlatformSettings,
  Profile,
  ProfileUpdate,
  Service,
  Session,
  SignUpInput,
  SyncJob,
  TimeOff,
} from './types';

function mapProfile(row: any): Profile {
  return {
    id: row.id,
    email: row.email ?? '',
    role: row.role ?? 'psychologist',
    slug: row.slug ?? '',
    fullName: row.full_name ?? '',
    specialty: row.specialty ?? '',
    bio: row.bio ?? '',
    city: row.city ?? '',
    modality: row.modality ?? '',
    photoUrl: row.photo_url ?? '',
    paymentInstructions: row.payment_instructions ?? '',
    planStatus: row.plan_status ?? 'trial',
    trialEndsAt: row.trial_ends_at,
    subscriptionPaidUntil: row.subscription_paid_until ?? null,
    onboarded: Boolean(row.onboarded),
    transferReportedAt: row.transfer_reported_at ?? null,
    transferNote: row.transfer_note ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapService(row: any): Service {
  return {
    id: row.id,
    profileId: row.profile_id,
    name: row.name,
    durationMin: row.duration_min,
    priceClp: row.price_clp,
    active: row.active,
    createdAt: row.created_at,
  };
}

function mapRule(row: any): AvailabilityRule {
  return {
    id: row.id,
    profileId: row.profile_id,
    weekday: row.weekday,
    start: String(row.start_time).slice(0, 5),
    end: String(row.end_time).slice(0, 5),
  };
}

function mapTimeOff(row: any): TimeOff {
  return {
    id: row.id,
    profileId: row.profile_id,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    reason: row.reason ?? undefined,
    createdAt: row.created_at,
  };
}

function mapAppointment(row: any): Appointment {
  return {
    id: row.id,
    profileId: row.profile_id,
    serviceId: row.service_id ?? null,
    serviceName: row.service_name,
    durationMin: row.duration_min,
    priceClp: row.price_clp,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    patientName: row.patient_name,
    patientEmail: row.patient_email,
    patientPhone: row.patient_phone ?? undefined,
    reason: row.reason ?? undefined,
    status: row.status,
    cancelToken: row.cancel_token,
    googleEventId: row.google_event_id ?? null,
    reminderSentAt: row.reminder_sent_at ?? null,
    createdAt: row.created_at,
  };
}

function mapPayment(row: any): Payment {
  return {
    id: row.id,
    profileId: row.profile_id,
    amountClp: row.amount_clp,
    paidAt: row.paid_at,
    periodFrom: row.period_from,
    periodTo: row.period_to,
    note: row.note ?? null,
    confirmedBy: row.confirmed_by ?? '',
  };
}

function mapSettings(row: any): PlatformSettings {
  return {
    bankName: row.bank_name ?? '',
    accountType: row.account_type ?? '',
    accountNumber: row.account_number ?? '',
    holderName: row.holder_name ?? '',
    holderRut: row.holder_rut ?? '',
    holderEmail: row.holder_email ?? '',
    transferNote: row.transfer_note ?? '',
  };
}

function mapSyncJob(row: any): SyncJob {
  return {
    id: row.id,
    profileId: row.profile_id,
    appointmentId: row.appointment_id ?? null,
    action: row.action,
    attempts: row.attempts ?? 0,
    lastError: row.last_error ?? null,
    runAfter: row.run_after,
    doneAt: row.done_at ?? null,
  };
}

function throwRpcError(error: { message?: string } | null): never {
  const message = error?.message ?? 'Error inesperado.';
  if (message.includes('SLOT_TAKEN')) throw new SlotTakenError();
  if (message.includes('SUBSCRIPTION_UNAVAILABLE')) throw new SubscriptionUnavailableError();
  if (message.includes('VALIDATION:')) {
    throw new BookingValidationError(message.split('VALIDATION:')[1].trim());
  }
  if (message.includes('PERMISSION:')) throw new PermissionError(message.split('PERMISSION:')[1].trim());
  throw new BookingValidationError(message);
}

export function createSupabaseSource(url: string, anonKey: string): DataSource {
  const supabase: SupabaseClient = createClient(url, anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });

  async function currentSession(): Promise<Session | null> {
    const { data } = await supabase.auth.getSession();
    const user = data.session?.user;
    if (!user) return null;
    const { data: profile } = await supabase.from('profiles').select('id,email,role').eq('id', user.id).maybeSingle();
    return { userId: user.id, email: profile?.email ?? user.email ?? '', role: profile?.role === 'admin' ? 'admin' : 'psychologist' };
  }

  async function notify(payload: Record<string, unknown>) {
    try {
      await supabase.functions.invoke('notify', { body: payload });
    } catch {
      // El correo es best-effort; la reserva ya quedó guardada.
    }
  }

  const auth: AuthApi = {
    async signUp(input: SignUpInput): Promise<Session> {
      const email = input.email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new AuthError('Ingresa un correo electrónico válido.');
      if (input.password.length < 8) throw new AuthError('La contraseña debe tener al menos 8 caracteres.');
      if (input.fullName.trim().length < 2) throw new AuthError('Ingresa tu nombre completo.');
      const { data, error } = await supabase.auth.signUp({
        email,
        password: input.password,
        options: { data: { full_name: input.fullName.trim() } },
      });
      if (error) throw new AuthError(error.message);
      if (!data.session || !data.user) {
        throw new AuthError('Te enviamos un correo para confirmar tu cuenta. Confírmalo y luego inicia sesión.');
      }
      const { data: profile, error: pErr } = await supabase
        .from('profiles')
        .select('email,role')
        .eq('id', data.user.id)
        .single();
      if (pErr) throw new AuthError('No se pudo crear tu perfil. Intenta nuevamente.');
      return {
        userId: data.user.id,
        email: profile?.email ?? email,
        role: profile?.role === 'admin' ? 'admin' : 'psychologist',
      };
    },
    async signIn(email: string, password: string): Promise<Session> {
      const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
      if (error) throw new AuthError();
      const { data: profile, error: pErr } = await supabase
        .from('profiles')
        .select('email,role')
        .eq('id', data.user.id)
        .single();
      if (pErr) throw new AuthError('No se encontró tu perfil.');
      return { userId: data.user.id, email: profile.email, role: profile.role === 'admin' ? 'admin' : 'psychologist' };
    },
    async signOut(): Promise<void> {
      await supabase.auth.signOut();
    },
    async getSession(): Promise<Session | null> {
      return currentSession();
    },
  };

  const source: DataSource = {
    auth,

    async getProfile(profileId: string): Promise<Profile | null> {
      const { data, error } = await supabase.from('profiles').select('*').eq('id', profileId).maybeSingle();
      if (error) throw new PermissionError();
      return data ? mapProfile(data) : null;
    },

    async getProfileBySlug(slug: string): Promise<Profile | null> {
      const { data } = await supabase.from('public_profiles').select('*').eq('slug', slug).maybeSingle();
      return data ? mapProfile({ ...data, email: '', role: 'psychologist' }) : null;
    },

    async updateProfile(profileId: string, patch: Partial<ProfileUpdate>): Promise<Profile> {
      const row: Record<string, unknown> = {};
      if (patch.slug !== undefined) {
        const normalized = normalizeSlug(patch.slug);
        if (!isValidSlug(normalized)) {
          throw new BookingValidationError(['El enlace público no es válido. Usa entre 3 y 50 caracteres: letras minúsculas, números y guiones.']);
        }
        row.slug = normalized;
      }
      if (patch.fullName !== undefined) row.full_name = patch.fullName.trim();
      if (patch.specialty !== undefined) row.specialty = patch.specialty.trim();
      if (patch.bio !== undefined) row.bio = patch.bio.trim();
      if (patch.city !== undefined) row.city = patch.city.trim();
      if (patch.modality !== undefined) row.modality = patch.modality.trim();
      if (patch.photoUrl !== undefined) row.photo_url = patch.photoUrl.trim();
      if (patch.paymentInstructions !== undefined) row.payment_instructions = patch.paymentInstructions.trim();
      if (patch.onboarded !== undefined) row.onboarded = patch.onboarded;
      const { data, error } = await supabase.from('profiles').update(row).eq('id', profileId).select('*').single();
      if (error) {
        if (error.code === '23505') throw new BookingValidationError(['Ese enlace público ya está en uso. Elige otro.']);
        throw new PermissionError();
      }
      return mapProfile(data);
    },

    async listServices(profileId: string, opts?: { onlyActive?: boolean }): Promise<Service[]> {
      let query = supabase.from('services').select('*').eq('profile_id', profileId).order('created_at');
      if (opts?.onlyActive) query = query.eq('active', true);
      const { data, error } = await query;
      if (error) return [];
      return (data ?? []).map(mapService);
    },

    async createService(profileId: string, input: ServiceInput): Promise<Service> {
      const validation = validateServiceInput(input);
      if (!validation.ok) throw new BookingValidationError(validation.errors);
      const { data, error } = await supabase
        .from('services')
        .insert({
          profile_id: profileId,
          name: input.name.trim(),
          duration_min: input.durationMin,
          price_clp: input.priceClp,
          active: input.active ?? true,
        })
        .select('*')
        .single();
      if (error) throw new PermissionError();
      return mapService(data);
    },

    async updateService(serviceId: string, patch: Partial<ServiceInput>): Promise<Service> {
      const { data: current, error: cErr } = await supabase.from('services').select('*').eq('id', serviceId).single();
      if (cErr || !current) throw new NotFoundError('Servicio no encontrado.');
      const merged = mapService({ ...current, ...{
        name: patch.name ?? current.name,
        duration_min: patch.durationMin ?? current.duration_min,
        price_clp: patch.priceClp ?? current.price_clp,
        active: patch.active ?? current.active,
      } });
      const validation = validateServiceInput(merged);
      if (!validation.ok) throw new BookingValidationError(validation.errors);
      const { data, error } = await supabase
        .from('services')
        .update({ name: merged.name.trim(), duration_min: merged.durationMin, price_clp: merged.priceClp, active: merged.active })
        .eq('id', serviceId)
        .select('*')
        .single();
      if (error) throw new PermissionError();
      return mapService(data);
    },

    async deleteService(serviceId: string): Promise<void> {
      const { error } = await supabase.from('services').delete().eq('id', serviceId);
      if (error) throw new PermissionError();
    },

    async listAvailability(profileId: string): Promise<AvailabilityRule[]> {
      const { data } = await supabase
        .from('availability_rules')
        .select('*')
        .eq('profile_id', profileId)
        .order('weekday')
        .order('start_time');
      return (data ?? []).map(mapRule);
    },

    async replaceAvailability(profileId, rules) {
      const validation = validateAvailabilityRules(rules);
      if (!validation.ok) throw new BookingValidationError(validation.errors);
      const { error: delErr } = await supabase.from('availability_rules').delete().eq('profile_id', profileId);
      if (delErr) throw new PermissionError();
      if (rules.length === 0) return [];
      const { data, error } = await supabase
        .from('availability_rules')
        .insert(rules.map((r) => ({ profile_id: profileId, weekday: r.weekday, start_time: r.start, end_time: r.end })))
        .select('*');
      if (error) throw new PermissionError();
      return (data ?? []).map(mapRule);
    },

    async listTimeOff(profileId: string): Promise<TimeOff[]> {
      const { data, error } = await supabase.from('time_off').select('*').eq('profile_id', profileId).order('starts_at');
      if (error) throw new PermissionError();
      return (data ?? []).map(mapTimeOff);
    },

    async addTimeOff(profileId: string, input: TimeOffInput): Promise<TimeOff> {
      const validation = validateTimeOffRange(input.startsAt, input.endsAt, new Date());
      if (!validation.ok) throw new BookingValidationError(validation.errors);
      const { data, error } = await supabase
        .from('time_off')
        .insert({ profile_id: profileId, starts_at: input.startsAt, ends_at: input.endsAt, reason: input.reason?.trim() || null })
        .select('*')
        .single();
      if (error) throw new BookingValidationError(['No se pudo guardar el bloqueo. Revisa las fechas.']);
      return mapTimeOff(data);
    },

    async removeTimeOff(timeOffId: string): Promise<void> {
      const { error } = await supabase.from('time_off').delete().eq('id', timeOffId);
      if (error) throw new PermissionError();
    },

    async listAppointments(profileId: string, range) {
      let query = supabase.from('appointments').select('*').eq('profile_id', profileId).order('starts_at');
      if (range?.from) query = query.gte('starts_at', range.from);
      if (range?.to) query = query.lte('starts_at', range.to);
      const { data, error } = await query;
      if (error) throw new PermissionError();
      return (data ?? []).map(mapAppointment);
    },

    async getBusyIntervals(profileId: string, fromISO: string, toISO: string): Promise<BusyInterval[]> {
      const busy: BusyInterval[] = [];
      const { data } = await supabase.rpc('get_busy_intervals', {
        p_profile_id: profileId,
        p_from: fromISO,
        p_to: toISO,
      });
      for (const row of (data ?? []) as any[]) {
        busy.push({ startsAt: row.starts_at, endsAt: row.ends_at, source: row.source });
      }
      try {
        const { data: g } = await supabase.functions.invoke('google-calendar', {
          body: { action: 'freebusy', profileId, from: fromISO, to: toISO },
        });
        const items = (g as any)?.busy ?? [];
        for (const item of items) {
          busy.push({ startsAt: item.startsAt ?? item.start, endsAt: item.endsAt ?? item.end, source: 'google' });
        }
      } catch {
        // Si Google no responde, los cupos según AgendaPsi siguen disponibles.
      }
      return busy;
    },

    async bookAppointment(input: BookingInput): Promise<Appointment> {
      const { data, error } = await supabase.rpc('book_appointment', {
        p_slug: input.slug,
        p_service_id: input.serviceId,
        p_starts_at: input.startsAt,
        p_patient_name: input.patientName,
        p_patient_email: input.patientEmail,
        p_patient_phone: input.patientPhone ?? null,
        p_reason: input.reason ?? null,
      });
      if (error) throwRpcError(error);
      const appt = mapAppointment(data);
      await notify({ type: 'booking_created', appointmentId: appt.id });
      return appt;
    },

    async updateAppointmentStatus(profileId: string, appointmentId: string, status: AppointmentStatus): Promise<Appointment> {
      const { data, error } = await supabase
        .from('appointments')
        .update({ status })
        .eq('id', appointmentId)
        .eq('profile_id', profileId)
        .select('*')
        .single();
      if (error || !data) throw new NotFoundError('Cita no encontrada.');
      if (status === 'cancelled') await notify({ type: 'booking_cancelled', appointmentId });
      return mapAppointment(data);
    },

    async rescheduleAppointment(profileId: string, appointmentId: string, newStartsAt: string): Promise<Appointment> {
      void profileId;
      const { data, error } = await supabase.rpc('reschedule_appointment', {
        p_appointment_id: appointmentId,
        p_new_starts_at: newStartsAt,
      });
      if (error) throwRpcError(error);
      const appt = mapAppointment(data);
      await notify({ type: 'booking_rescheduled', appointmentId: appt.id });
      return appt;
    },

    async getAppointmentByToken(token: string): Promise<Appointment | null> {
      const { data } = await supabase.rpc('get_appointment_by_token', { p_token: token });
      const row = Array.isArray(data) ? data[0] : data;
      return row ? mapAppointment(row) : null;
    },

    async cancelByToken(token: string): Promise<Appointment> {
      const { data, error } = await supabase.rpc('cancel_appointment_by_token', { p_token: token });
      if (error) throwRpcError(error);
      const appt = mapAppointment(data);
      await notify({ type: 'booking_cancelled', appointmentId: appt.id });
      return appt;
    },

    async reportTransfer(profileId: string, note: string): Promise<Profile> {
      const { data, error } = await supabase
        .from('profiles')
        .update({ transfer_reported_at: new Date().toISOString(), transfer_note: note.trim().slice(0, 500) })
        .eq('id', profileId)
        .select('*')
        .single();
      if (error || !data) throw new PermissionError();
      await notify({ type: 'transfer_reported', profileId });
      return mapProfile(data);
    },

    async listPayments(profileId: string): Promise<Payment[]> {
      const { data, error } = await supabase
        .from('subscription_payments')
        .select('*')
        .eq('profile_id', profileId)
        .order('paid_at', { ascending: false });
      if (error) return [];
      return (data ?? []).map(mapPayment);
    },

    async getPlatformSettings(): Promise<PlatformSettings> {
      const { data } = await supabase.from('platform_settings').select('*').eq('id', 1).single();
      if (!data) throw new NotFoundError('Configuración no disponible.');
      return mapSettings(data);
    },

    async adminUpdateSettings(patch: Partial<PlatformSettings>): Promise<PlatformSettings> {
      const row: Record<string, unknown> = {};
      if (patch.bankName !== undefined) row.bank_name = patch.bankName;
      if (patch.accountType !== undefined) row.account_type = patch.accountType;
      if (patch.accountNumber !== undefined) row.account_number = patch.accountNumber;
      if (patch.holderName !== undefined) row.holder_name = patch.holderName;
      if (patch.holderRut !== undefined) row.holder_rut = patch.holderRut;
      if (patch.holderEmail !== undefined) row.holder_email = patch.holderEmail;
      if (patch.transferNote !== undefined) row.transfer_note = patch.transferNote;
      const { data, error } = await supabase.from('platform_settings').update(row).eq('id', 1).select('*').single();
      if (error) throw new PermissionError();
      return mapSettings(data);
    },

    async adminListProfiles(): Promise<Profile[]> {
      const { data, error } = await supabase.from('profiles').select('*').eq('role', 'psychologist').order('created_at');
      if (error) throw new PermissionError();
      return (data ?? []).map(mapProfile);
    },

    async adminActivateDays(profileId: string, days = 30, note = '') {
      const { data, error } = await supabase.rpc('admin_activate_days', {
        p_profile_id: profileId,
        p_days: days,
        p_note: note,
      });
      if (error) throw new PermissionError();
      const payload = data as any;
      return { profile: mapProfile(payload.profile), payment: mapPayment(payload.payment) };
    },

    async adminSetStatus(profileId: string, status: StoredPlanStatus): Promise<Profile> {
      const { data, error } = await supabase.rpc('admin_set_status', { p_profile_id: profileId, p_status: status });
      if (error) throw new PermissionError();
      return mapProfile(data);
    },

    async getCalendarConnection(profileId: string): Promise<CalendarConnection> {
      const { data } = await supabase.from('calendar_connections').select('*').eq('profile_id', profileId).maybeSingle();
      if (!data) return { profileId, connected: false, calendarId: 'primary' };
      return {
        profileId,
        connected: Boolean(data.connected),
        calendarId: data.calendar_id ?? 'primary',
        email: data.email ?? undefined,
        connectedAt: data.connected_at ?? undefined,
        lastSyncAt: data.last_sync_at ?? undefined,
      };
    },

    async connectGoogleCalendar(profileId: string): Promise<CalendarConnection> {
      const { data, error } = await supabase.functions.invoke('google-calendar', {
        body: { action: 'connect', profileId },
      });
      if (error) throw new PermissionError('No se pudo iniciar la conexión con Google Calendar.');
      return {
        profileId,
        connected: false,
        calendarId: 'primary',
        authUrl: (data as any)?.url,
      };
    },

    async disconnectGoogleCalendar(profileId: string): Promise<CalendarConnection> {
      const { error } = await supabase
        .from('calendar_connections')
        .update({ connected: false, access_token: null, refresh_token: null, email: null })
        .eq('profile_id', profileId);
      if (error) throw new PermissionError();
      return { profileId, connected: false, calendarId: 'primary' };
    },

    async listSyncJobs(profileId: string): Promise<SyncJob[]> {
      const { data } = await supabase
        .from('calendar_sync_jobs')
        .select('*')
        .eq('profile_id', profileId)
        .order('created_at', { ascending: false });
      return (data ?? []).map(mapSyncJob);
    },

    async retrySyncJobs(profileId: string): Promise<SyncJob[]> {
      const { data: pending } = await supabase
        .from('calendar_sync_jobs')
        .select('*')
        .eq('profile_id', profileId)
        .is('done_at', null);
      for (const job of pending ?? []) {
        await supabase
          .from('calendar_sync_jobs')
          .update({ attempts: (job.attempts ?? 0) + 1, done_at: new Date().toISOString(), last_error: null })
          .eq('id', job.id);
      }
      try {
        await supabase.functions.invoke('google-calendar', { body: { action: 'process_outbox', profileId } });
      } catch {
        // se reintentará en la próxima pasada
      }
      return source.listSyncJobs(profileId);
    },
  };

  return source;
}

// Utilidades exportadas para tests de integración/edge cases
export { validateBookingRequest, slotMatchesAvailability, extendPaidUntil };
