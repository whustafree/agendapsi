import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Guardas de regresión para la capa de infraestructura (SQL y Edge Functions) que no se puede
 * ejecutar en este entorno sin Supabase/Deno. Verifican que las correcciones de la revisión
 * final sigan presentes; la verificación de comportamiento real requiere integración con Supabase.
 */
const root = resolve(__dirname, '..');
const read = (path: string) => readFileSync(resolve(root, path), 'utf8');

describe('hardening SQL', () => {
  const sql = read('supabase/migrations/20261216000002_hardening.sql');

  it('protege columnas sensibles de profiles contra auto-escalada', () => {
    expect(sql).toMatch(/create trigger profiles_protect_columns/i);
    expect(sql).toMatch(/revoke update on public\.profiles from authenticated, anon/i);
    expect(sql).toMatch(/grant update \(slug, full_name, specialty, bio, city, modality, photo_url, payment_instructions, onboarded, transfer_reported_at, transfer_note\)/i);
    expect(sql).toMatch(/new\.role is distinct from old\.role/i);
    expect(sql).toMatch(/new\.plan_status is distinct from old\.plan_status/i);
  });

  it('impone solo lectura al vencer la suscripción mediante RLS', () => {
    expect(sql).toMatch(/create or replace function public\.can_manage/i);
    expect(sql).toMatch(/create policy services_insert[\s\S]*can_manage\(profile_id\)/i);
    expect(sql).toMatch(/create policy availability_insert[\s\S]*can_manage\(profile_id\)/i);
    expect(sql).toMatch(/create policy time_off_insert[\s\S]*can_manage\(profile_id\)/i);
  });

  it('reemplaza disponibilidad de forma atómica', () => {
    expect(sql).toMatch(/create or replace function public\.replace_availability\(p_rules jsonb\)/i);
    expect(sql).toMatch(/delete from public\.availability_rules where profile_id = v_profile_id/i);
  });

  it('encola Google Calendar atómicamente con un trigger en appointments', () => {
    expect(sql).toMatch(/create trigger appointments_calendar_sync/i);
    expect(sql).toMatch(/after insert or update of status, starts_at, ends_at/i);
    expect(sql).toMatch(/old\.status = 'confirmed' and new\.status = 'cancelled'/i);
  });

  it('oculta los tokens OAuth a los clientes', () => {
    expect(sql).toMatch(/revoke all on public\.calendar_connections from authenticated, anon/i);
    expect(sql).toMatch(/grant select \(profile_id, connected, calendar_id, email, connected_at, last_sync_at\)/i);
  });

  it('corrige la duración por segundos, agrega límites de entrada y rate limiting en book_appointment', () => {
    expect(sql).toMatch(/v_local_secs := extract\(hour from v_local_time\)/i);
    expect(sql).toMatch(/v_local_secs \+ v_service\.duration_min \* 60 <= v_end_secs/i);
    expect(sql).toMatch(/Demasiadas reservas recientes desde este correo/i);
    expect(sql).toMatch(/Demasiadas solicitudes de reserva/i);
    expect(sql).toMatch(/char_length\(trim\(coalesce\(p_patient_name, ''\)\)\) > 100/i);
  });

  it('permite avisar la transferencia aun en modo solo lectura mediante RPC', () => {
    expect(sql).toMatch(/create or replace function public\.report_transfer/i);
    expect(sql).toMatch(/grant execute on function public\.report_transfer\(text\) to authenticated/i);
  });

  it('resetea el recordatorio al reprogramar y los avisos al reactivar', () => {
    expect(sql).toMatch(/reminder_sent_at = null/i);
    expect(sql).toMatch(/paid_notice_sent_at = null/i);
    expect(sql).toMatch(/trial_notice_sent_at = null/i);
  });
});

describe('Edge Functions', () => {
  const notify = read('supabase/functions/notify/index.ts');
  const google = read('supabase/functions/google-calendar/index.ts');
  const reminders = read('supabase/functions/reminders/index.ts');

  it('notify autentica llamadas y deduplica correos', () => {
    expect(notify).toMatch(/async function authenticate\(req: Request\)/);
    expect(notify).toMatch(/const serviceOnly = \['reminder', 'trial_ending', 'subscription_ending', 'transfer_reported'\]/);
    expect(notify).toMatch(/claimNotification/);
    expect(notify).toMatch(/notification_log/);
  });

  it('google-calendar cifra tokens, limita freebusy y usa timeout de 2 s', () => {
    expect(google).toMatch(/async function encryptToken/);
    expect(google).toMatch(/async function decryptToken/);
    expect(google).toMatch(/AbortSignal\.timeout\(2000\)/);
    expect(google).toMatch(/toMs - fromMs > 45 \* 24 \* 60 \* 60 \* 1000/);
    expect(google).toMatch(/appt\.status !== 'confirmed'/);
    expect(google).toMatch(/async function handleDisconnect/);
  });

  it('reminders avisa también el vencimiento de suscripciones activas', () => {
    expect(reminders).toMatch(/subscription_ending/);
    expect(reminders).toMatch(/paid_notice_sent_at/);
  });
});

describe('adaptador Supabase', () => {
  const adapter = read('src/data/supabase.ts');

  it('no expone tokens de calendario y desconecta vía Edge Function', () => {
    expect(adapter).toMatch(/select\('profile_id, connected, calendar_id, email, connected_at, last_sync_at'\)/);
    expect(adapter).toMatch(/action: 'disconnect'/);
  });

  it('usa timeout de 2 s para freebusy y re-chequea Google al reservar', () => {
    expect(adapter).toMatch(/withTimeout<BusyInterval\[\] \| null>\(request, 2000, null\)/);
    expect(adapter).toMatch(/gBusy\.some\(\(b\) => rangesOverlap/);
    expect(adapter).toMatch(/rpc\('replace_availability'/);
    expect(adapter).toMatch(/rpc\('report_transfer'/);
  });

  it('retrySyncJobs no marca trabajos como hechos antes de procesarlos', () => {
    const start = adapter.indexOf('async retrySyncJobs');
    const body = adapter.slice(start, start + 450);
    expect(body).not.toMatch(/done_at:\s*new Date/);
    expect(body).not.toMatch(/\.update\(/);
    expect(body).toMatch(/action: 'process_outbox'/);
  });
});
