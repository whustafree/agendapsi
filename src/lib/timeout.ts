/**
 * Resuelve con el valor de la promesa si se cumple antes de `ms`; en caso contrario
 * (timeout o rechazo) resuelve con `fallback`. Útil para dependencias best-effort como Google Calendar.
 */
export function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(fallback);
      }
    }, ms);
    const finish = (value: T) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(value);
      }
    };
    promise.then(
      (value) => finish(value),
      () => finish(fallback),
    );
  });
}
