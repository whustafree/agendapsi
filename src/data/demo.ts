import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';
import { isSlotFree, rangesOverlap, slotMatchesAvailability, weekdayOfDate, addMinutes, DEFAULT_TIME_ZONE } from '../domain/slots';
import { canPatientCancel, validateBookingRequest } from '../domain/booking';
import { SUBSCRIPTION_PRICE_CLP, extendPaidUntil, canAcceptBookings, subscriptionState, TRIAL_DAYS } from '../domain/subscription';
import { isValidSlug, normalizeSlug, uniqueSlug } from '../domain/slug';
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

interface DemoUser {
  id: string;
  email: string;
  passwordHash: string;
  role: 'psychologist' | 'admin';
  profileId: string;
}

interface DemoState {
  version: 1;
  users: DemoUser[];
  session: Session | null;
  profiles: Profile[];
  services: Service[];
  availability: AvailabilityRule[];
  timeOff: TimeOff[];
  appointments: Appointment[];
  calendarConnections: CalendarConnection[];
  syncJobs: SyncJob[];
  payments: Payment[];
  settings: PlatformSettings;
}

export interface DemoSourceOptions {
  storageKey?: string;
  storage?: Storage;
  clock?: () => Date;
}

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const uid = () => crypto.randomUUID();
const hashPassword = (pw: string) => btoa(unescape(encodeURIComponent(pw)));
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function addDaysToDateStr(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days, 12)).toISOString().slice(0, 10);
}

function nextWeekdayIso(now: Date, startOffset: number, time: string, timeZone = DEFAULT_TIME_ZONE): string {
  const baseDate = formatInTimeZone(now, timeZone, 'yyyy-MM-dd');
  for (let i = startOffset; i < startOffset + 14; i++) {
    const date = addDaysToDateStr(baseDate, i);
    const wd = weekdayOfDate(date);
    if (wd >= 1 && wd <= 5) {
      return fromZonedTime(`${date}T${time}:00`, timeZone).toISOString();
    }
  }
  throw new Error('No weekday found');
}

export function seedState(now: Date): DemoState {
  const nowIso = now.toISOString();
  const psyId = 'psy-demo-ana';
  const adminId = 'admin-demo';
  const day = 24 * 60 * 60 * 1000;

  const profile: Profile = {
    id: psyId,
    email: 'ana@agendapsi.cl',
    role: 'psychologist',
    slug: 'dra-ana-perez',
    fullName: 'Dra. Ana Pérez',
    specialty: 'Psicóloga clínica',
    bio: 'Acompaño a personas adultas en procesos de ansiedad, estrés laboral y transiciones vitales. Trabajo con un enfoque cognitivo-conductual integrativo, en un espacio cuidado, confidencial y sin juicios. Atención online y presencial en Providencia.',
    city: 'Santiago · Providencia',
    modality: 'Sesiones online y presenciales',
    photoUrl: '',
    paymentInstructions:
      'Pago por transferencia a nombre de Ana Pérez — Banco Estado, Cuenta Vista N° 12345678. Envía el comprobante por WhatsApp al +56 9 5555 0101 indicando tu nombre y la fecha de tu hora.',
    planStatus: 'trial',
    trialEndsAt: new Date(now.getTime() + 10 * day).toISOString(),
    subscriptionPaidUntil: null,
    onboarded: true,
    transferReportedAt: null,
    transferNote: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const adminProfile: Profile = {
    id: adminId,
    email: 'admin@agendapsi.cl',
    role: 'admin',
    slug: 'administracion',
    fullName: 'Equipo AgendaPsi',
    specialty: '',
    bio: '',
    city: '',
    modality: '',
    onboarded: true,
    planStatus: 'active',
    trialEndsAt: new Date(now.getTime() + 365 * day).toISOString(),
    subscriptionPaidUntil: new Date(now.getTime() + 365 * day).toISOString(),
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const service1: Service = {
    id: 'svc-individual',
    profileId: psyId,
    name: 'Terapia individual',
    durationMin: 50,
    priceClp: 35000,
    active: true,
    createdAt: nowIso,
  };
  const service2: Service = {
    id: 'svc-primera',
    profileId: psyId,
    name: 'Primera consulta',
    durationMin: 60,
    priceClp: 40000,
    active: true,
    createdAt: nowIso,
  };
  const service3: Service = {
    id: 'svc-pareja',
    profileId: psyId,
    name: 'Terapia de pareja',
    durationMin: 60,
    priceClp: 45000,
    active: true,
    createdAt: nowIso,
  };

  const availability: AvailabilityRule[] = [1, 2, 3, 4, 5].map((wd) => ({
    id: `rule-${wd}-am`,
    profileId: psyId,
    weekday: wd,
    start: '09:00',
    end: '13:00',
  }));
  for (const wd of [2, 4]) {
    availability.push({ id: `rule-${wd}-pm`, profileId: psyId, weekday: wd, start: '15:00', end: '19:00' });
  }

  const appt1Start = nextWeekdayIso(now, 2, '10:00');
  const appt2Start = nextWeekdayIso(now, 4, '11:00');
  const pastStart = nextWeekdayIso(now, -7, '10:00');

  const appointments: Appointment[] = [
    {
      id: 'appt-demo-1',
      profileId: psyId,
      serviceId: service1.id,
      serviceName: service1.name,
      durationMin: service1.durationMin,
      priceClp: service1.priceClp,
      startsAt: appt1Start,
      endsAt: addMinutes(appt1Start, service1.durationMin),
      patientName: 'Camila Rojas',
      patientEmail: 'camila.rojas@example.com',
      patientPhone: '+56 9 4444 2211',
      reason: 'Primera sesión, ansiedad laboral',
      status: 'confirmed',
      cancelToken: 'demo-token-camila',
      createdAt: nowIso,
    },
    {
      id: 'appt-demo-2',
      profileId: psyId,
      serviceId: service2.id,
      serviceName: service2.name,
      durationMin: service2.durationMin,
      priceClp: service2.priceClp,
      startsAt: appt2Start,
      endsAt: addMinutes(appt2Start, service2.durationMin),
      patientName: 'Matías Fuentes',
      patientEmail: 'matias.fuentes@example.com',
      patientPhone: '+56 9 6333 8844',
      status: 'confirmed',
      cancelToken: 'demo-token-matias',
      createdAt: nowIso,
    },
    {
      id: 'appt-demo-3',
      profileId: psyId,
      serviceId: service1.id,
      serviceName: service1.name,
      durationMin: service1.durationMin,
      priceClp: service1.priceClp,
      startsAt: pastStart,
      endsAt: addMinutes(pastStart, service1.durationMin),
      patientName: 'Valentina Soto',
      patientEmail: 'valentina.soto@example.com',
      status: 'completed',
      cancelToken: 'demo-token-valentina',
      createdAt: nowIso,
    },
  ];

  return {
    version: 1,
    users: [
      {
        id: psyId,
        email: 'ana@agendapsi.cl',
        passwordHash: hashPassword('demo1234'),
        role: 'psychologist',
        profileId: psyId,
      },
      {
        id: adminId,
        email: 'admin@agendapsi.cl',
        passwordHash: hashPassword('admin1234'),
        role: 'admin',
        profileId: adminId,
      },
    ],
    session: null,
    profiles: [profile, adminProfile],
    services: [service1, service2, service3],
    availability,
    timeOff: [],
    appointments,
    calendarConnections: [{ profileId: psyId, connected: false, calendarId: 'primary' }],
    syncJobs: [],
    payments: [],
    settings: {
      bankName: 'Banco de Chile',
      accountType: 'Cuenta Corriente',
      accountNumber: '00123456789',
      holderName: 'AgendaPsi SpA',
      holderRut: '77.123.456-7',
      holderEmail: 'pagos@agendapsi.cl',
      transferNote:
        'Transfiere $9.900 CLP y envía el comprobante a pagos@agendapsi.cl indicando el correo de tu cuenta. Activamos tu suscripción en menos de 24 horas hábiles.',
    },
  };
}

class DemoAuth implements AuthApi {
  constructor(private readonly ds: DemoDataSource) {}
  signUp(input: SignUpInput) {
    return this.ds.signUp(input);
  }
  signIn(email: string, password: string) {
    return this.ds.signIn(email, password);
  }
  signOut() {
    return this.ds.signOutInternal();
  }
  getSession() {
    return this.ds.getSessionInternal();
  }
}

export class DemoDataSource implements DataSource {
  readonly auth: AuthApi;
  private readonly storage: Storage;
  private readonly storageKey: string;
  private readonly clock: () => Date;
  private state: DemoState;

  constructor(options: DemoSourceOptions = {}) {
    this.storage = options.storage ?? window.localStorage;
    this.storageKey = options.storageKey ?? 'agendapsi-demo-v1';
    this.clock = options.clock ?? (() => new Date());
    this.auth = new DemoAuth(this);
    this.state = this.load();
  }

  private load(): DemoState {
    try {
      const raw = this.storage.getItem(this.storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as DemoState;
        if (parsed && parsed.version === 1 && Array.isArray(parsed.profiles)) return parsed;
      }
    } catch {
      // storage corrupto: re-sembrar
    }
    const seeded = seedState(this.now());
    this.persist(seeded);
    return seeded;
  }

  private persist(state: DemoState = this.state) {
    this.storage.setItem(this.storageKey, JSON.stringify(state));
  }

  private now(): Date {
    return this.clock();
  }
  private nowIso(): string {
    return this.clock().toISOString();
  }

  private session(): Session | null {
    return this.state.session;
  }
  private requireAuth(): Session {
    const s = this.session();
    if (!s) throw new PermissionError('Inicia sesión para continuar.');
    return s;
  }
  private requireOwner(profileId: string) {
    const s = this.requireAuth();
    if (s.role !== 'admin' && s.userId !== profileId) throw new PermissionError();
  }
  private requireOwnerOrAdmin(profileId: string) {
    const s = this.requireAuth();
    if (s.role !== 'admin' && s.userId !== profileId) throw new PermissionError();
  }
  private requireAdmin() {
    const s = this.requireAuth();
    if (s.role !== 'admin') throw new PermissionError('Solo el administrador puede hacer esto.');
  }

  // ---------- Auth ----------
  async signUp(input: SignUpInput): Promise<Session> {
    const email = input.email.trim().toLowerCase();
    const name = input.fullName.trim();
    if (!EMAIL_RE.test(email)) throw new AuthError('Ingresa un correo electrónico válido.');
    if (input.password.length < 8) throw new AuthError('La contraseña debe tener al menos 8 caracteres.');
    if (name.length < 2) throw new AuthError('Ingresa tu nombre completo.');
    if (this.state.users.some((u) => u.email === email)) throw new AuthError('Ya existe una cuenta con ese correo.');

    const id = `psy-${uid()}`;
    const rawBase = normalizeSlug(name);
    const base = rawBase.length >= 3 && isValidSlug(rawBase) ? rawBase : 'psicologo';
    const taken = this.state.profiles.filter((p) => p.slug).map((p) => p.slug);
    const slug = uniqueSlug(base, taken);
    const now = this.now();
    const nowIso = now.toISOString();
    const profile: Profile = {
      id,
      email,
      role: 'psychologist',
      slug,
      fullName: name,
      specialty: '',
      bio: '',
      city: '',
      modality: '',
      photoUrl: '',
      paymentInstructions: '',
      planStatus: 'trial',
      trialEndsAt: new Date(now.getTime() + TRIAL_DAYS * 24 * 60 * 60 * 1000).toISOString(),
      subscriptionPaidUntil: null,
      onboarded: false,
      transferReportedAt: null,
      transferNote: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const user: DemoUser = { id, email, passwordHash: hashPassword(input.password), role: 'psychologist', profileId: id };
    this.state.users.push(user);
    this.state.profiles.push(profile);
    this.state.calendarConnections.push({ profileId: id, connected: false, calendarId: 'primary' });
    const session: Session = { userId: id, email, role: 'psychologist' };
    this.state.session = session;
    this.persist();
    return clone(session);
  }

  async signIn(email: string, password: string): Promise<Session> {
    const normalized = email.trim().toLowerCase();
    const user = this.state.users.find((u) => u.email === normalized);
    if (!user || user.passwordHash !== hashPassword(password)) throw new AuthError();
    const session: Session = { userId: user.profileId, email: user.email, role: user.role };
    this.state.session = session;
    this.persist();
    return clone(session);
  }

  async signOutInternal(): Promise<void> {
    this.state.session = null;
    this.persist();
  }

  async getSessionInternal(): Promise<Session | null> {
    return this.state.session ? clone(this.state.session) : null;
  }

  // ---------- Perfiles ----------
  async getProfile(profileId: string): Promise<Profile | null> {
    this.requireOwnerOrAdmin(profileId);
    const p = this.state.profiles.find((x) => x.id === profileId);
    return p ? clone(p) : null;
  }

  async getProfileBySlug(slug: string): Promise<Profile | null> {
    const p = this.state.profiles.find((x) => x.role === 'psychologist' && x.onboarded && x.slug === slug);
    return p ? clone(p) : null;
  }

  async updateProfile(profileId: string, patch: Partial<ProfileUpdate>): Promise<Profile> {
    this.requireOwner(profileId);
    const profile = this.state.profiles.find((x) => x.id === profileId);
    if (!profile) throw new NotFoundError('Perfil no encontrado.');
    if (patch.slug !== undefined) {
      const normalized = normalizeSlug(patch.slug);
      if (!isValidSlug(normalized)) {
        throw new BookingValidationError([
          'El enlace público debe tener entre 3 y 50 caracteres (letras minúsculas, números y guiones) y no puede ser una palabra reservada.',
        ]);
      }
      if (this.state.profiles.some((p) => p.id !== profileId && p.slug === normalized)) {
        throw new BookingValidationError(['Ese enlace público ya está en uso. Elige otro.']);
      }
      profile.slug = normalized;
    }
    if (patch.fullName !== undefined) profile.fullName = patch.fullName.trim();
    if (patch.specialty !== undefined) profile.specialty = patch.specialty.trim();
    if (patch.bio !== undefined) profile.bio = patch.bio.trim();
    if (patch.city !== undefined) profile.city = patch.city.trim();
    if (patch.modality !== undefined) profile.modality = patch.modality.trim();
    if (patch.photoUrl !== undefined) profile.photoUrl = patch.photoUrl.trim();
    if (patch.paymentInstructions !== undefined) profile.paymentInstructions = patch.paymentInstructions.trim();
    if (patch.onboarded !== undefined) profile.onboarded = patch.onboarded;
    profile.updatedAt = this.nowIso();
    this.persist();
    return clone(profile);
  }

  // ---------- Servicios ----------
  async listServices(profileId: string, opts?: { onlyActive?: boolean }): Promise<Service[]> {
    if (!opts?.onlyActive) this.requireOwnerOrAdmin(profileId);
    return clone(
      this.state.services
        .filter((s) => s.profileId === profileId && (!opts?.onlyActive || s.active))
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    );
  }

  async createService(profileId: string, input: ServiceInput): Promise<Service> {
    this.requireOwner(profileId);
    const validation = validateServiceInput(input);
    if (!validation.ok) throw new BookingValidationError(validation.errors);
    const service: Service = {
      id: `svc-${uid()}`,
      profileId,
      name: input.name.trim(),
      durationMin: input.durationMin,
      priceClp: input.priceClp,
      active: input.active ?? true,
      createdAt: this.nowIso(),
    };
    this.state.services.push(service);
    this.persist();
    return clone(service);
  }

  async updateService(serviceId: string, patch: Partial<ServiceInput>): Promise<Service> {
    const service = this.state.services.find((s) => s.id === serviceId);
    if (!service) throw new NotFoundError('Servicio no encontrado.');
    this.requireOwner(service.profileId);
    const merged = { ...service, ...patch };
    const validation = validateServiceInput(merged);
    if (!validation.ok) throw new BookingValidationError(validation.errors);
    Object.assign(service, {
      name: merged.name.trim(),
      durationMin: merged.durationMin,
      priceClp: merged.priceClp,
      active: merged.active ?? true,
    });
    this.persist();
    return clone(service);
  }

  async deleteService(serviceId: string): Promise<void> {
    const service = this.state.services.find((s) => s.id === serviceId);
    if (!service) return;
    this.requireOwner(service.profileId);
    this.state.services = this.state.services.filter((s) => s.id !== serviceId);
    this.persist();
  }

  // ---------- Disponibilidad ----------
  async listAvailability(profileId: string): Promise<AvailabilityRule[]> {
    return clone(
      this.state.availability
        .filter((r) => r.profileId === profileId)
        .sort((a, b) => a.weekday - b.weekday || a.start.localeCompare(b.start)),
    );
  }

  async replaceAvailability(
    profileId: string,
    rules: { weekday: number; start: string; end: string }[],
  ): Promise<AvailabilityRule[]> {
    this.requireOwner(profileId);
    const validation = validateAvailabilityRules(rules);
    if (!validation.ok) throw new BookingValidationError(validation.errors);
    this.state.availability = this.state.availability.filter((r) => r.profileId !== profileId);
    const created = rules.map((r) => ({ id: `rule-${uid()}`, profileId, weekday: r.weekday, start: r.start, end: r.end }));
    this.state.availability.push(...created);
    this.persist();
    return clone(created);
  }

  async listTimeOff(profileId: string): Promise<TimeOff[]> {
    this.requireOwnerOrAdmin(profileId);
    return clone(this.state.timeOff.filter((t) => t.profileId === profileId).sort((a, b) => a.startsAt.localeCompare(b.startsAt)));
  }

  async addTimeOff(profileId: string, input: TimeOffInput): Promise<TimeOff> {
    this.requireOwner(profileId);
    const validation = validateTimeOffRange(input.startsAt, input.endsAt, this.now());
    if (!validation.ok) throw new BookingValidationError(validation.errors);
    const item: TimeOff = {
      id: `off-${uid()}`,
      profileId,
      startsAt: new Date(input.startsAt).toISOString(),
      endsAt: new Date(input.endsAt).toISOString(),
      reason: input.reason?.trim().slice(0, 200) || undefined,
      createdAt: this.nowIso(),
    };
    this.state.timeOff.push(item);
    this.persist();
    return clone(item);
  }

  async removeTimeOff(timeOffId: string): Promise<void> {
    const item = this.state.timeOff.find((t) => t.id === timeOffId);
    if (!item) return;
    this.requireOwner(item.profileId);
    this.state.timeOff = this.state.timeOff.filter((t) => t.id !== timeOffId);
    this.persist();
  }

  // ---------- Citas ----------
  async listAppointments(profileId: string, range?: { from?: string; to?: string }): Promise<Appointment[]> {
    this.requireOwnerOrAdmin(profileId);
    const fromMs = range?.from ? new Date(range.from).getTime() : null;
    const toMs = range?.to ? new Date(range.to).getTime() : null;
    return clone(
      this.state.appointments
        .filter((a) => {
          if (a.profileId !== profileId) return false;
          const ms = new Date(a.startsAt).getTime();
          if (fromMs !== null && ms < fromMs) return false;
          if (toMs !== null && ms > toMs) return false;
          return true;
        })
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
    );
  }

  private computeBusy(profileId: string, fromISO: string, toISO: string): BusyInterval[] {
    const fromMs = new Date(fromISO).getTime();
    const toMs = new Date(toISO).getTime();
    const busy: BusyInterval[] = [];
    for (const a of this.state.appointments) {
      if (a.profileId !== profileId || a.status !== 'confirmed') continue;
      if (rangesOverlap(a.startsAt, a.endsAt, new Date(fromMs).toISOString(), new Date(toMs).toISOString())) {
        busy.push({ startsAt: a.startsAt, endsAt: a.endsAt, source: 'appointment' });
      }
    }
    for (const t of this.state.timeOff) {
      if (t.profileId !== profileId) continue;
      if (rangesOverlap(t.startsAt, t.endsAt, new Date(fromMs).toISOString(), new Date(toMs).toISOString())) {
        busy.push({ startsAt: t.startsAt, endsAt: t.endsAt, source: 'time_off' });
      }
    }
    return busy;
  }

  async getBusyIntervals(profileId: string, fromISO: string, toISO: string): Promise<BusyInterval[]> {
    return clone(this.computeBusy(profileId, fromISO, toISO));
  }

  private enqueueSync(profileId: string, appointmentId: string, action: SyncJob['action']) {
    const conn = this.state.calendarConnections.find((c) => c.profileId === profileId);
    if (!conn?.connected) return;
    this.state.syncJobs.push({
      id: `job-${uid()}`,
      profileId,
      appointmentId,
      action,
      attempts: 0,
      lastError: null,
      runAfter: this.nowIso(),
      doneAt: null,
    });
  }

  async bookAppointment(input: BookingInput): Promise<Appointment> {
    const profile = this.state.profiles.find((p) => p.role === 'psychologist' && p.onboarded && p.slug === input.slug);
    if (!profile) throw new BookingValidationError(['La página de reservas no existe.']);
    const state = subscriptionState(profile, this.now());
    if (!canAcceptBookings(state)) throw new SubscriptionUnavailableError();

    const validation = validateBookingRequest(input, this.now());
    if (!validation.ok) throw new BookingValidationError(validation.errors);

    const service = this.state.services.find((s) => s.id === input.serviceId && s.profileId === profile.id && s.active);
    if (!service) throw new BookingValidationError(['El servicio seleccionado no está disponible.']);

    const rules = this.state.availability.filter((r) => r.profileId === profile.id);
    if (!slotMatchesAvailability(input.startsAt, service.durationMin, rules)) {
      throw new BookingValidationError(['El horario seleccionado no está disponible. Elige otro cupo.']);
    }

    const startsAt = new Date(input.startsAt).toISOString();
    const endsAt = addMinutes(startsAt, service.durationMin);
    const busy = this.computeBusy(profile.id, startsAt, endsAt);
    if (!isSlotFree(startsAt, service.durationMin, busy)) throw new SlotTakenError();

    const appointment: Appointment = {
      id: `appt-${uid()}`,
      profileId: profile.id,
      serviceId: service.id,
      serviceName: service.name,
      durationMin: service.durationMin,
      priceClp: service.priceClp,
      startsAt,
      endsAt,
      patientName: input.patientName.trim(),
      patientEmail: input.patientEmail.trim().toLowerCase(),
      patientPhone: input.patientPhone?.trim() || undefined,
      reason: input.reason?.trim() || undefined,
      status: 'confirmed',
      cancelToken: uid(),
      createdAt: this.nowIso(),
    };
    this.state.appointments.push(appointment);
    this.enqueueSync(profile.id, appointment.id, 'create');
    this.persist();
    return clone(appointment);
  }

  async updateAppointmentStatus(profileId: string, appointmentId: string, status: AppointmentStatus): Promise<Appointment> {
    this.requireOwner(profileId);
    const appt = this.state.appointments.find((a) => a.id === appointmentId && a.profileId === profileId);
    if (!appt) throw new NotFoundError('Cita no encontrada.');
    appt.status = status;
    if (status === 'cancelled') this.enqueueSync(profileId, appt.id, 'delete');
    this.persist();
    return clone(appt);
  }

  async rescheduleAppointment(profileId: string, appointmentId: string, newStartsAt: string): Promise<Appointment> {
    this.requireOwner(profileId);
    const appt = this.state.appointments.find((a) => a.id === appointmentId && a.profileId === profileId);
    if (!appt) throw new NotFoundError('Cita no encontrada.');
    if (appt.status !== 'confirmed') throw new BookingValidationError(['Solo se pueden reprogramar citas confirmadas.']);
    const validation = validateBookingRequest(
      {
        slug: '',
        serviceId: appt.serviceId ?? '',
        startsAt: newStartsAt,
        patientName: appt.patientName,
        patientEmail: appt.patientEmail,
      },
      this.now(),
    );
    if (!validation.ok) throw new BookingValidationError(validation.errors);
    const rules = this.state.availability.filter((r) => r.profileId === profileId);
    if (!slotMatchesAvailability(newStartsAt, appt.durationMin, rules)) {
      throw new BookingValidationError(['El horario elegido no está dentro de tu disponibilidad.']);
    }
    const startsAt = new Date(newStartsAt).toISOString();
    const endsAt = addMinutes(startsAt, appt.durationMin);
    const busy = this.computeBusy(profileId, startsAt, endsAt);
    if (!isSlotFree(startsAt, appt.durationMin, busy)) throw new SlotTakenError();
    appt.startsAt = startsAt;
    appt.endsAt = endsAt;
    this.enqueueSync(profileId, appt.id, 'update');
    this.persist();
    return clone(appt);
  }

  async getAppointmentByToken(token: string): Promise<Appointment | null> {
    const appt = this.state.appointments.find((a) => a.cancelToken === token);
    return appt ? clone(appt) : null;
  }

  async cancelByToken(token: string): Promise<Appointment> {
    const appt = this.state.appointments.find((a) => a.cancelToken === token);
    if (!appt) throw new BookingValidationError(['El enlace de cancelación no es válido.']);
    if (appt.status !== 'confirmed') throw new BookingValidationError(['Esta cita ya no se puede cancelar.']);
    if (!canPatientCancel(appt.startsAt, this.now())) {
      throw new BookingValidationError([
        'Ya no es posible cancelar en línea (faltan menos de 24 horas). Contáctate directamente con el profesional.',
      ]);
    }
    appt.status = 'cancelled';
    this.enqueueSync(appt.profileId, appt.id, 'delete');
    this.persist();
    return clone(appt);
  }

  // ---------- Suscripción y admin ----------
  async reportTransfer(profileId: string, note: string): Promise<Profile> {
    this.requireOwner(profileId);
    const profile = this.state.profiles.find((p) => p.id === profileId);
    if (!profile) throw new NotFoundError('Perfil no encontrado.');
    profile.transferReportedAt = this.nowIso();
    profile.transferNote = note.trim().slice(0, 500);
    profile.updatedAt = this.nowIso();
    this.persist();
    return clone(profile);
  }

  async listPayments(profileId: string): Promise<Payment[]> {
    this.requireOwnerOrAdmin(profileId);
    return clone(this.state.payments.filter((p) => p.profileId === profileId).sort((a, b) => b.paidAt.localeCompare(a.paidAt)));
  }

  async getPlatformSettings(): Promise<PlatformSettings> {
    this.requireAuth();
    return clone(this.state.settings);
  }

  async adminUpdateSettings(patch: Partial<PlatformSettings>): Promise<PlatformSettings> {
    this.requireAdmin();
    this.state.settings = { ...this.state.settings, ...patch };
    this.persist();
    return clone(this.state.settings);
  }

  async adminListProfiles(): Promise<Profile[]> {
    this.requireAdmin();
    return clone(this.state.profiles.filter((p) => p.role === 'psychologist'));
  }

  async adminActivateDays(
    profileId: string,
    days = 30,
    note = '',
  ): Promise<{ profile: Profile; payment: Payment }> {
    this.requireAdmin();
    const session = this.requireAuth();
    const profile = this.state.profiles.find((p) => p.id === profileId && p.role === 'psychologist');
    if (!profile) throw new NotFoundError('Psicólogo no encontrado.');
    const now = this.now();
    const nowIso = now.toISOString();
    const currentMs = profile.subscriptionPaidUntil ? new Date(profile.subscriptionPaidUntil).getTime() : NaN;
    const periodFrom = Number.isFinite(currentMs) && currentMs > now.getTime() ? profile.subscriptionPaidUntil! : nowIso;
    const newUntil = extendPaidUntil(profile.subscriptionPaidUntil, now, days);
    profile.planStatus = 'active';
    profile.subscriptionPaidUntil = newUntil;
    profile.transferReportedAt = null;
    profile.transferNote = null;
    profile.updatedAt = nowIso;
    const payment: Payment = {
      id: `pay-${uid()}`,
      profileId,
      amountClp: SUBSCRIPTION_PRICE_CLP,
      paidAt: nowIso,
      periodFrom,
      periodTo: newUntil,
      note: note.trim() || null,
      confirmedBy: session.email,
    };
    this.state.payments.push(payment);
    this.persist();
    return { profile: clone(profile), payment: clone(payment) };
  }

  async adminSetStatus(profileId: string, status: StoredPlanStatus): Promise<Profile> {
    this.requireAdmin();
    const profile = this.state.profiles.find((p) => p.id === profileId && p.role === 'psychologist');
    if (!profile) throw new NotFoundError('Psicólogo no encontrado.');
    const now = this.now();
    if (status === 'suspended') {
      profile.planStatus = 'suspended';
    } else if (status === 'trial') {
      profile.planStatus = 'trial';
      profile.trialEndsAt = new Date(now.getTime() + TRIAL_DAYS * 24 * 60 * 60 * 1000).toISOString();
      profile.subscriptionPaidUntil = null;
    } else {
      profile.planStatus = 'active';
      const paidMs = profile.subscriptionPaidUntil ? new Date(profile.subscriptionPaidUntil).getTime() : NaN;
      if (!Number.isFinite(paidMs) || paidMs <= now.getTime()) {
        profile.subscriptionPaidUntil = extendPaidUntil(profile.subscriptionPaidUntil, now, 30);
      }
    }
    profile.updatedAt = now.toISOString();
    this.persist();
    return clone(profile);
  }

  // ---------- Google Calendar (simulado en demo) ----------
  private getConnection(profileId: string): CalendarConnection {
    let conn = this.state.calendarConnections.find((c) => c.profileId === profileId);
    if (!conn) {
      conn = { profileId, connected: false, calendarId: 'primary' };
      this.state.calendarConnections.push(conn);
    }
    return conn;
  }

  async getCalendarConnection(profileId: string): Promise<CalendarConnection> {
    this.requireOwner(profileId);
    return clone(this.getConnection(profileId));
  }

  async connectGoogleCalendar(profileId: string): Promise<CalendarConnection> {
    this.requireOwner(profileId);
    const profile = this.state.profiles.find((p) => p.id === profileId);
    const conn = this.getConnection(profileId);
    conn.connected = true;
    conn.calendarId = 'primary';
    conn.email = profile?.email;
    conn.connectedAt = this.nowIso();
    conn.lastSyncAt = this.nowIso();
    this.persist();
    return clone(conn);
  }

  async disconnectGoogleCalendar(profileId: string): Promise<CalendarConnection> {
    this.requireOwner(profileId);
    const conn = this.getConnection(profileId);
    conn.connected = false;
    delete conn.email;
    delete conn.connectedAt;
    delete conn.lastSyncAt;
    this.persist();
    return clone(conn);
  }

  async listSyncJobs(profileId: string): Promise<SyncJob[]> {
    this.requireOwner(profileId);
    return clone(this.state.syncJobs.filter((j) => j.profileId === profileId).sort((a, b) => b.runAfter.localeCompare(a.runAfter)));
  }

  async retrySyncJobs(profileId: string): Promise<SyncJob[]> {
    this.requireOwner(profileId);
    const nowIso = this.nowIso();
    for (const job of this.state.syncJobs) {
      if (job.profileId === profileId && !job.doneAt) {
        job.attempts += 1;
        job.lastError = null;
        job.doneAt = nowIso;
      }
    }
    this.persist();
    return this.listSyncJobs(profileId);
  }
}

export function createDemoSource(options: DemoSourceOptions = {}): DataSource {
  return new DemoDataSource(options);
}
