import type { EffectiveSubscriptionState, SubscriptionFields } from './types';

export const SUBSCRIPTION_PRICE_CLP = 9900;
export const TRIAL_DAYS = 14;
export const PLAN_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export function subscriptionState(profile: SubscriptionFields, now: Date): EffectiveSubscriptionState {
  if (profile.planStatus === 'suspended') return 'suspended';
  const nowMs = now.getTime();
  if (profile.planStatus === 'trial') {
    return new Date(profile.trialEndsAt).getTime() > nowMs ? 'trial' : 'past_due';
  }
  if (profile.planStatus === 'active') {
    return profile.subscriptionPaidUntil && new Date(profile.subscriptionPaidUntil).getTime() > nowMs
      ? 'active'
      : 'past_due';
  }
  return 'past_due';
}

export function canAcceptBookings(state: EffectiveSubscriptionState): boolean {
  return state === 'trial' || state === 'active';
}

export function isReadOnly(state: EffectiveSubscriptionState): boolean {
  return state === 'past_due' || state === 'suspended';
}

export function trialDaysLeft(profile: SubscriptionFields, now: Date): number {
  const diff = new Date(profile.trialEndsAt).getTime() - now.getTime();
  if (Number.isNaN(diff) || diff <= 0) return 0;
  return Math.ceil(diff / DAY_MS);
}

export function extendPaidUntil(currentPaidUntil: string | null, now: Date, days: number = PLAN_DAYS): string {
  const currentMs = currentPaidUntil ? new Date(currentPaidUntil).getTime() : NaN;
  const baseMs = Number.isFinite(currentMs) && currentMs > now.getTime() ? currentMs : now.getTime();
  return new Date(baseMs + days * DAY_MS).toISOString();
}
