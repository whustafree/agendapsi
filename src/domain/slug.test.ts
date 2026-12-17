import { describe, it, expect } from 'vitest';
import { isValidSlug, normalizeSlug, RESERVED_SLUGS, uniqueSlug } from './slug';

describe('normalizeSlug', () => {
  it('pasa a minúsculas, quita tildes y reemplaza espacios', () => {
    expect(normalizeSlug('Dra. Ana Pérez')).toBe('dra-ana-perez');
  });
  it('colapsa separadores y recorta guiones', () => {
    expect(normalizeSlug('  --Hola   Mundo__  ')).toBe('hola-mundo');
  });
  it('limita el largo a 50 caracteres', () => {
    expect(normalizeSlug('a'.repeat(80)).length).toBe(50);
  });
});

describe('isValidSlug', () => {
  it('acepta slug válido', () => {
    expect(isValidSlug('dra-ana-perez')).toBe(true);
  });
  it('rechaza muy corto, con mayúsculas o caracteres raros', () => {
    expect(isValidSlug('ab')).toBe(false);
    expect(isValidSlug('Ana')).toBe(false);
    expect(isValidSlug('ana_perez')).toBe(false);
    expect(isValidSlug('ana--perez')).toBe(false);
    expect(isValidSlug('-ana')).toBe(false);
  });
  it('rechaza slugs reservados', () => {
    for (const reserved of RESERVED_SLUGS) {
      expect(isValidSlug(reserved)).toBe(false);
    }
  });
});

describe('uniqueSlug', () => {
  it('devuelve la base si está libre', () => {
    expect(uniqueSlug('ana', [])).toBe('ana');
  });
  it('agrega sufijo numérico si está tomado', () => {
    expect(uniqueSlug('ana', ['ana'])).toBe('ana-2');
    expect(uniqueSlug('ana', ['ana', 'ana-2'])).toBe('ana-3');
  });
  it('mantiene el largo máximo de 50 al agregar un sufijo', () => {
    const base = 'a'.repeat(50);
    const result = uniqueSlug(base, [base]);
    expect(result.length).toBeLessThanOrEqual(50);
    expect(result.endsWith('-2')).toBe(true);
    expect(isValidSlug(result)).toBe(true);
  });
});
