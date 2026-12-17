import type {
  AvailabilityRule,
  BookingInput,
  BusyInterval,
  ServiceInput,
  StoredPlanStatus,
  SubscriptionFields,
  TimeOffInput,
} from '../domain/types';

export interface Profile extends SubscriptionFields {
  id: string;
  email: string;
  role: 'psychologist' | 'admin';
  slug: string;
  fullName: string;
  specialty: string;
  bio: string;
  city: string;
  modality: string;
  photoUrl?: string;
  paymentInstructions?: string;
  onboarded: boolean;
  transferReportedAt?: string | null;
  transferNote?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Service {
  id: string;
  profileId: string;
  name: string;
  durationMin: number;
  priceClp: number;
  active: boolean;
  createdAt: string;
}

export type AppointmentStatus = 'confirmed' | 'cancelled' | 'completed' | 'no_show';

export interface Appointment {
  id: string;
  profileId: string;
  serviceId: string | null;
  serviceName: string;
  durationMin: number;
  priceClp: number;
  startsAt: string;
  endsAt: string;
  patientName: string;
  patientEmail: string;
  patientPhone?: string;
  reason?: string;
  status: AppointmentStatus;
  cancelToken: string;
  googleEventId?: string | null;
  reminderSentAt?: string | null;
  createdAt: string;
}

export interface TimeOff {
  id: string;
  profileId: string;
  startsAt: string;
  endsAt: string;
  reason?: string;
  createdAt: string;
}

export interface CalendarConnection {
  profileId: string;
  connected: boolean;
  calendarId: string;
  email?: string;
  connectedAt?: string;
  lastSyncAt?: string;
  /** URL de autorización OAuth (solo Supabase). */
  authUrl?: string;
}

export interface SyncJob {
  id: string;
  profileId: string;
  appointmentId: string | null;
  action: 'create' | 'update' | 'delete';
  attempts: number;
  lastError?: string | null;
  runAfter: string;
  doneAt?: string | null;
}

export interface Payment {
  id: string;
  profileId: string;
  amountClp: number;
  paidAt: string;
  periodFrom: string;
  periodTo: string;
  note?: string | null;
  confirmedBy: string;
}

export interface PlatformSettings {
  bankName: string;
  accountType: string;
  accountNumber: string;
  holderName: string;
  holderRut: string;
  holderEmail: string;
  transferNote: string;
}

export interface Session {
  userId: string;
  email: string;
  role: 'psychologist' | 'admin';
}

export interface ProfileUpdate {
  slug: string;
  fullName: string;
  specialty: string;
  bio: string;
  city: string;
  modality: string;
  photoUrl: string;
  paymentInstructions: string;
  onboarded: boolean;
}

export interface SignUpInput {
  email: string;
  password: string;
  fullName: string;
}

export interface AuthApi {
  signUp(input: SignUpInput): Promise<Session>;
  signIn(email: string, password: string): Promise<Session>;
  signOut(): Promise<void>;
  getSession(): Promise<Session | null>;
}

export interface DataSource {
  auth: AuthApi;

  getProfile(profileId: string): Promise<Profile | null>;
  getProfileBySlug(slug: string): Promise<Profile | null>;
  updateProfile(profileId: string, patch: Partial<ProfileUpdate>): Promise<Profile>;

  listServices(profileId: string, opts?: { onlyActive?: boolean }): Promise<Service[]>;
  createService(profileId: string, input: ServiceInput): Promise<Service>;
  updateService(serviceId: string, patch: Partial<ServiceInput>): Promise<Service>;
  deleteService(serviceId: string): Promise<void>;

  listAvailability(profileId: string): Promise<AvailabilityRule[]>;
  replaceAvailability(
    profileId: string,
    rules: { weekday: number; start: string; end: string }[],
  ): Promise<AvailabilityRule[]>;

  listTimeOff(profileId: string): Promise<TimeOff[]>;
  addTimeOff(profileId: string, input: TimeOffInput): Promise<TimeOff>;
  removeTimeOff(timeOffId: string): Promise<void>;

  listAppointments(profileId: string, range?: { from?: string; to?: string }): Promise<Appointment[]>;
  getBusyIntervals(profileId: string, fromISO: string, toISO: string): Promise<BusyInterval[]>;
  bookAppointment(input: BookingInput): Promise<Appointment>;
  updateAppointmentStatus(profileId: string, appointmentId: string, status: AppointmentStatus): Promise<Appointment>;
  rescheduleAppointment(profileId: string, appointmentId: string, newStartsAt: string): Promise<Appointment>;
  getAppointmentByToken(token: string): Promise<Appointment | null>;
  cancelByToken(token: string): Promise<Appointment>;

  reportTransfer(profileId: string, note: string): Promise<Profile>;
  listPayments(profileId: string): Promise<Payment[]>;

  getPlatformSettings(): Promise<PlatformSettings>;
  adminUpdateSettings(patch: Partial<PlatformSettings>): Promise<PlatformSettings>;
  adminListProfiles(): Promise<Profile[]>;
  adminActivateDays(profileId: string, days?: number, note?: string): Promise<{ profile: Profile; payment: Payment }>;
  adminSetStatus(profileId: string, status: StoredPlanStatus): Promise<Profile>;

  getCalendarConnection(profileId: string): Promise<CalendarConnection>;
  connectGoogleCalendar(profileId: string): Promise<CalendarConnection>;
  disconnectGoogleCalendar(profileId: string): Promise<CalendarConnection>;
  listSyncJobs(profileId: string): Promise<SyncJob[]>;
  retrySyncJobs(profileId: string): Promise<SyncJob[]>;
}
