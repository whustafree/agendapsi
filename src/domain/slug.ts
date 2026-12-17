export const RESERVED_SLUGS = ['admin', 'api', 'login', 'register', 'app', 'auth', 'onboarding', 'cancelar', 'legal', 'supabase', 'assets'];

export function normalizeSlug(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50)
    .replace(/-+$/g, '');
}

export function isValidSlug(slug: string): boolean {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return false;
  if (slug.length < 3 || slug.length > 50) return false;
  return !RESERVED_SLUGS.includes(slug);
}

export function uniqueSlug(base: string, taken: string[]): string {
  if (!taken.includes(base)) return base;
  const MAX_LENGTH = 50;
  let i = 2;
  while (true) {
    const suffix = `-${i}`;
    const trimmedBase = base.slice(0, MAX_LENGTH - suffix.length).replace(/-+$/g, '');
    const candidate = `${trimmedBase}${suffix}`;
    if (!taken.includes(candidate)) return candidate;
    i++;
  }
}
