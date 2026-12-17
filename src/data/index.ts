import { createDemoSource } from './demo';
import { createSupabaseSource } from './supabase';
import type { DataSource } from './types';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

function build(): DataSource {
  if (url && anonKey) return createSupabaseSource(url, anonKey);
  return createDemoSource();
}

let singleton: DataSource | null = null;

export function getDataSource(): DataSource {
  if (!singleton) singleton = build();
  return singleton;
}

export function isDemoMode(): boolean {
  return !(url && anonKey);
}

export type { DataSource } from './types';
export * from './errors';
export * from './types';
