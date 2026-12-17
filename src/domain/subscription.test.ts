import { describe, it, expect } from 'vitest';
import { canAcceptBookings, extendPaidUntil, isReadOnly, subscriptionState, trialDaysLeft } from './subscription';
import type { SubscriptionFields } from './types';

const now = new Date('2026-12-16T12:00:00.000Z');

function profile(overrides: Partial<SubscriptionFields> = {}): SubscriptionFields {
  return {
    planStatus: 'trial',
    trialEndsAt: '2026-12-30T12:00:00.000Z',
    subscriptionPaidUntil: null,
    ...overrides,
  };
}

describe('subscriptionState', () => {
  it('está en trial mientras no vence la prueba', () => {
    expect(subscriptionState(profile(), now)).toBe('trial');
  });

  it('pasa a past_due cuando vence la prueba', () => {
    expect(subscriptionState(profile({ trialEndsAt: '2026-12-16T11:59:59.000Z' }), now)).toBe('past_due');
  });

  it('active mientras la fecha pagada es futura', () => {
    expect(
      subscriptionState(profile({ planStatus: 'active', subscriptionPaidUntil: '2027-01-15T12:00:00.000Z' }), now),
    ).toBe('active');
  });

  it('un active vencido pasa a past_due', () => {
    expect(
      subscriptionState(profile({ planStatus: 'active', subscriptionPaidUntil: '2026-12-01T12:00:00.000Z' }), now),
    ).toBe('past_due');
  });

  it('suspended manda sobre todo', () => {
    expect(subscriptionState(profile({ planStatus: 'suspended' }), now)).toBe('suspended');
  });
});

describe('canAcceptBookings / isReadOnly', () => {
  it('solo trial y active aceptan reservas', () => {
    expect(canAcceptBookings('trial')).toBe(true);
    expect(canAcceptBookings('active')).toBe(true);
    expect(canAcceptBookings('past_due')).toBe(false);
    expect(canAcceptBookings('suspended')).toBe(false);
  });
  it('past_due y suspended son solo lectura', () => {
    expect(isReadOnly('past_due')).toBe(true);
    expect(isReadOnly('suspended')).toBe(true);
    expect(isReadOnly('trial')).toBe(false);
    expect(isReadOnly('active')).toBe(false);
  });
});

describe('trialDaysLeft', () => {
  it('calcula días restantes redondeando hacia arriba', () => {
    expect(trialDaysLeft(profile({ trialEndsAt: '2026-12-18T18:00:00.000Z' }), now)).toBe(3);
  });
  it('nunca es negativo', () => {
    expect(trialDaysLeft(profile({ trialEndsAt: '2026-12-01T00:00:00.000Z' }), now)).toBe(0);
  });
});

describe('extendPaidUntil', () => {
  it('extiende 30 días desde hoy si no hay pago vigente', () => {
    expect(extendPaidUntil(null, now)).toBe('2027-01-15T12:00:00.000Z');
  });
  it('extiende desde la fecha pagada si todavía es futura (no pierde días)', () => {
    expect(extendPaidUntil('2026-12-31T12:00:00.000Z', now)).toBe('2027-01-30T12:00:00.000Z');
  });
  it('extiende desde hoy si la fecha pagada ya venció', () => {
    expect(extendPaidUntil('2026-11-01T12:00:00.000Z', now)).toBe('2027-01-15T12:00:00.000Z');
  });
  it('respeta días personalizados', () => {
    expect(extendPaidUntil(null, now, 15)).toBe('2026-12-31T12:00:00.000Z');
  });
});
