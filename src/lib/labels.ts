import type { AppointmentStatus } from '../data/types';
import type { EffectiveSubscriptionState } from '../domain/types';

export function appointmentStatusLabel(status: AppointmentStatus): string {
  switch (status) {
    case 'confirmed':
      return 'Confirmada';
    case 'cancelled':
      return 'Cancelada';
    case 'completed':
      return 'Asistida';
    case 'no_show':
      return 'No asistió';
  }
}

export function appointmentStatusTone(status: AppointmentStatus): 'sage' | 'gray' | 'red' | 'amber' {
  switch (status) {
    case 'confirmed':
      return 'sage';
    case 'cancelled':
      return 'red';
    case 'completed':
      return 'gray';
    case 'no_show':
      return 'amber';
  }
}

export function subscriptionLabel(state: EffectiveSubscriptionState): string {
  switch (state) {
    case 'trial':
      return 'Prueba gratuita';
    case 'active':
      return 'Activa';
    case 'past_due':
      return 'Pago pendiente';
    case 'suspended':
      return 'Suspendida';
  }
}

export function subscriptionTone(state: EffectiveSubscriptionState): 'sage' | 'amber' | 'red' | 'gray' {
  switch (state) {
    case 'trial':
      return 'sage';
    case 'active':
      return 'sage';
    case 'past_due':
      return 'amber';
    case 'suspended':
      return 'red';
  }
}
