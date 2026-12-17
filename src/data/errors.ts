export class AuthError extends Error {
  constructor(message = 'Correo o contraseña incorrectos.') {
    super(message);
    this.name = 'AuthError';
  }
}

export class PermissionError extends Error {
  constructor(message = 'No tienes permiso para realizar esta acción.') {
    super(message);
    this.name = 'PermissionError';
  }
}

export class NotFoundError extends Error {
  constructor(message = 'No encontrado.') {
    super(message);
    this.name = 'NotFoundError';
  }
}

export class BookingValidationError extends Error {
  errors: string[];
  constructor(errors: string[] | string) {
    const list = Array.isArray(errors) ? errors : [errors];
    super(list.join(' '));
    this.name = 'BookingValidationError';
    this.errors = list;
  }
}

export class SlotTakenError extends Error {
  constructor(message = 'Ese horario ya no está disponible. Elige otro, por favor.') {
    super(message);
    this.name = 'SlotTakenError';
  }
}

export class SubscriptionUnavailableError extends Error {
  constructor(message = 'Esta agenda no está recibiendo reservas por el momento.') {
    super(message);
    this.name = 'SubscriptionUnavailableError';
  }
}
