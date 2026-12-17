// Supabase Edge Function: reminders (invocada por cron cada hora)
// Envía recordatorios 24 h antes de cada sesión, avisos de fin de prueba y procesa la cola de Google Calendar.
import { createClient } from 'npm:@supabase/supabase-js@2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const CRON_SECRET = Deno.env.get('CRON_SECRET') ?? '';
const admin = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

async function invokeFunction(name: string, body: unknown) {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/${name}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${SERVICE_ROLE}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) console.error(`${name} error`, res.status, await res.text());
  return res.ok;
}

Deno.serve(async (req) => {
  const auth = req.headers.get('Authorization') ?? '';
  const cronHeader = req.headers.get('x-cron-secret') ?? '';
  if (auth !== `Bearer ${SERVICE_ROLE}` && (!CRON_SECRET || cronHeader !== CRON_SECRET)) {
    return json({ error: 'No autorizado' }, 401);
  }
  const now = new Date();
  const in24h = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
  const nowIso = now.toISOString();
  let remindersSent = 0;
  let trialsNotified = 0;
  let subscriptionsNotified = 0;
  let outboxProfiles = 0;

  // 1) Recordatorios de citas confirmadas dentro de las próximas 24 horas
  const { data: appointments } = await admin
    .from('appointments')
    .select('id')
    .eq('status', 'confirmed')
    .is('reminder_sent_at', null)
    .gt('starts_at', nowIso)
    .lte('starts_at', in24h)
    .limit(100);
  for (const appt of appointments ?? []) {
    if (await invokeFunction('notify', { type: 'reminder', appointmentId: appt.id })) remindersSent++;
  }

  // 2) Avisos de fin de prueba (próximas 24 h, sin aviso previo y sin transferencia reportada)
  const { data: trials } = await admin
    .from('profiles')
    .select('id')
    .eq('role', 'psychologist')
    .eq('plan_status', 'trial')
    .is('trial_notice_sent_at', null)
    .is('transfer_reported_at', null)
    .gt('trial_ends_at', nowIso)
    .lte('trial_ends_at', in24h)
    .limit(100);
  for (const profile of trials ?? []) {
    if (await invokeFunction('notify', { type: 'trial_ending', profileId: profile.id })) {
      await admin.from('profiles').update({ trial_notice_sent_at: nowIso }).eq('id', profile.id);
      trialsNotified++;
    }
  }

  // 2b) Avisos de vencimiento de suscripciones activas (próximas 24 h)
  const { data: activeSubs } = await admin
    .from('profiles')
    .select('id')
    .eq('role', 'psychologist')
    .eq('plan_status', 'active')
    .is('paid_notice_sent_at', null)
    .gt('subscription_paid_until', nowIso)
    .lte('subscription_paid_until', in24h)
    .limit(100);
  for (const profile of activeSubs ?? []) {
    if (await invokeFunction('notify', { type: 'subscription_ending', profileId: profile.id })) {
      await admin.from('profiles').update({ paid_notice_sent_at: nowIso }).eq('id', profile.id);
      subscriptionsNotified++;
    }
  }

  // 3) Procesar la cola de sincronización con Google Calendar de los perfiles con trabajos pendientes
  const { data: jobs } = await admin
    .from('calendar_sync_jobs')
    .select('profile_id')
    .is('done_at', null)
    .lte('run_after', nowIso)
    .limit(200);
  const profileIds = [...new Set((jobs ?? []).map((j) => j.profile_id))];
  for (const profileId of profileIds) {
    if (await invokeFunction('google-calendar', { action: 'process_outbox', profileId })) outboxProfiles++;
  }

  return json({ ok: true, remindersSent, trialsNotified, subscriptionsNotified, outboxProfiles });
});
