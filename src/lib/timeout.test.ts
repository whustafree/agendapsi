import { describe, it, expect, vi } from 'vitest';
import { withTimeout } from './timeout';

describe('withTimeout', () => {
  it('devuelve el resultado si la promesa se resuelve antes del límite', async () => {
    await expect(withTimeout(Promise.resolve('ok'), 100, 'fallback')).resolves.toBe('ok');
  });

  it('devuelve el fallback si la promesa tarda más que el límite', async () => {
    vi.useFakeTimers();
    try {
      const pending = new Promise<string>(() => {});
      const promise = withTimeout(pending, 2000, 'fallback');
      await vi.advanceTimersByTimeAsync(2001);
      await expect(promise).resolves.toBe('fallback');
    } finally {
      vi.useRealTimers();
    }
  });

  it('devuelve el fallback si la promesa rechaza', async () => {
    await expect(withTimeout(Promise.reject(new Error('falla')), 100, 'fallback')).resolves.toBe('fallback');
  });
});
