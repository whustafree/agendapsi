export type StoredPlanStatus = 'trial' | 'active' | 'suspended';
export type EffectiveSubscriptionState = 'trial' | 'active' | 'past_due' | 'suspended';

export interface SubscriptionFields {
  planStatus: StoredPlanStatus;
  trialEndsAt: string;
  subscriptionPaidUntil: string | null;
}

export interface AvailabilityRule {
  id: string;
  profileId: string;
  /** 0 = domingo ... 6 = sábado (hora local del perfil) */
  weekday: number;
  /** HH:mm en hora local */
  start: string;
  /** HH:mm en hora local */
  end: string;
}

export interface BusyInterval {
  startsAt: string;
  endsAt: string;
  source: 'appointment' | 'time_off' | 'google' | 'manual';
}

export interface BookingInput {
  slug: string;
  serviceId: string;
  startsAt: string;
  patientName: string;
  patientEmail: string;
  patientPhone?: string;
  reason?: string;
}

export interface ValidationResult {
  ok: boolean;
  errors: string[];
}

export interface ServiceInput {
  name: string;
  durationMin: number;
  priceClp: number;
  active?: boolean;
}

export interface TimeOffInput {
  startsAt: string;
  endsAt: string;
  reason?: string;
}
