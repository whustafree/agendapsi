// Supabase Edge Function: google-calendar
// OAuth connect/callback, consulta de ocupados (free/busy) y procesamiento de la cola de sincronización.
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const GOOGLE_CLIENT_ID = Deno.env.get('GOOGLE_CLIENT_ID') ?? '';
const GOOGLE_CLIENT_SECRET = Deno.env.get('GOOGLE_CLIENT_SECRET') ?? '';
const GOOGLE_REDIRECT_URI = Deno.env.get('GOOGLE_REDIRECT_URI') ?? `${SUPABASE_URL}/functions/v1/google-calendar/callback`;
const APP_URL = Deno.env.get('APP_URL') ?? 'http://localhost:5173';

const admin = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

const TOKEN_ENCRYPTION_KEY = Deno.env.get('TOKEN_ENCRYPTION_KEY') ?? GOOGLE_CLIENT_SECRET ?? 'agendapsi-dev-key';

function b64urlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecode(value: string): Uint8Array {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function getTokenCryptoKey(): Promise<CryptoKey> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(TOKEN_ENCRYPTION_KEY));
  return crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

async function encryptToken(plain: string | null | undefined): Promise<string | null> {
  if (!plain) return null;
  const key = await getTokenCryptoKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(plain)));
  return `v1.${b64urlEncode(iv)}.${b64urlEncode(cipher)}`;
}

async function decryptToken(stored: string | null | undefined): Promise<string | null> {
  if (!stored) return null;
  if (!stored.startsWith('v1.')) return stored; // compatibilidad con tokens antiguos en texto plano
  const parts = stored.split('.');
  if (parts.length !== 3) return null;
  const key = await getTokenCryptoKey();
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: b64urlDecode(parts[1]) },
    key,
    b64urlDecode(parts[2]),
  );
  return new TextDecoder().decode(plain);
}

async function hmac(value: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(GOOGLE_CLIENT_SECRET || 'agendapsi-state'),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value));
  return btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function makeState(profileId: string): Promise<string> {
  const payload = `${profileId}.${Date.now()}`;
  const sig = await hmac(payload);
  return `${btoa(payload).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}.${sig}`;
}

async function verifyState(state: string): Promise<string | null> {
  const [encoded, sig] = state.split('.');
  if (!encoded || !sig) return null;
  const padded = encoded.replace(/-/g, '+').replace(/_/g, '/');
  const payload = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4));
  if ((await hmac(payload)) !== sig) return null;
  const [profileId, ts] = payload.split('.');
  if (!profileId || !ts) return null;
  if (Date.now() - Number(ts) > 15 * 60 * 1000) return null;
  return profileId;
}

async function getUserFromRequest(req: Request) {
  const authHeader = req.headers.get('Authorization') ?? '';
  const token = authHeader.replace(/^Bearer\s+/i, '');
  if (!token) return null;
  if (token === SERVICE_ROLE) return { service: true, userId: null, profileId: null };
  const client = createClient(SUPABASE_URL, token, { auth: { persistSession: false } });
  const { data } = await client.auth.getUser(token);
  if (!data.user) return null;
  return { service: false, userId: data.user.id, profileId: data.user.id };
}

async function getAccessToken(profileId: string): Promise<string | null> {
  const { data: conn } = await admin.from('calendar_connections').select('*').eq('profile_id', profileId).maybeSingle();
  if (!conn?.connected) return null;
  const expiresMs = conn.token_expires_at ? new Date(conn.token_expires_at).getTime() : 0;
  const currentAccess = await decryptToken(conn.access_token);
  if (currentAccess && expiresMs > Date.now() + 60_000) return currentAccess;
  const refreshToken = await decryptToken(conn.refresh_token);
  if (!refreshToken) return null;
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: GOOGLE_CLIENT_ID,
      client_secret: GOOGLE_CLIENT_SECRET,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) {
    console.error('Google refresh error', res.status, await res.text());
    return null;
  }
  const tokens = await res.json();
  const expiresAt = new Date(Date.now() + (tokens.expires_in ?? 3600) * 1000).toISOString();
  await admin
    .from('calendar_connections')
    .update({
      access_token: await encryptToken(tokens.access_token),
      token_expires_at: expiresAt,
      last_sync_at: new Date().toISOString(),
    })
    .eq('profile_id', profileId);
  return tokens.access_token;
}

async function handleConnect(req: Request) {
  const user = await getUserFromRequest(req);
  if (!user?.profileId) return json({ error: 'No autenticado' }, 401);
  if (!GOOGLE_CLIENT_ID) return json({ error: 'Google Calendar no está configurado en el servidor.' }, 500);
  const state = await makeState(user.profileId);
  const params = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: GOOGLE_REDIRECT_URI,
    response_type: 'code',
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    scope: 'https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.readonly',
    state,
  });
  return json({ url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}` });
}

async function handleCallback(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  if (!code || !state) return Response.redirect(`${APP_URL}/app/calendario?google=error`, 302);
  const profileId = await verifyState(state);
  if (!profileId) return Response.redirect(`${APP_URL}/app/calendario?google=error`, 302);
  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: GOOGLE_CLIENT_ID,
      client_secret: GOOGLE_CLIENT_SECRET,
      redirect_uri: GOOGLE_REDIRECT_URI,
      grant_type: 'authorization_code',
    }),
  });
  if (!tokenRes.ok) {
    console.error('Google token exchange error', await tokenRes.text());
    return Response.redirect(`${APP_URL}/app/calendario?google=error`, 302);
  }
  const tokens = await tokenRes.json();
  const { data: profile } = await admin.from('profiles').select('email').eq('id', profileId).maybeSingle();
  const { data: previous } = await admin.from('calendar_connections').select('refresh_token').eq('profile_id', profileId).maybeSingle();
  const refreshPlain = tokens.refresh_token ?? (previous?.refresh_token ? await decryptToken(previous.refresh_token) : null);
  const expiresAt = new Date(Date.now() + (tokens.expires_in ?? 3600) * 1000).toISOString();
  const { error } = await admin.from('calendar_connections').upsert({
    profile_id: profileId,
    connected: true,
    calendar_id: 'primary',
    email: profile?.email ?? null,
    access_token: await encryptToken(tokens.access_token),
    refresh_token: await encryptToken(refreshPlain),
    token_expires_at: expiresAt,
    connected_at: new Date().toISOString(),
    last_sync_at: new Date().toISOString(),
  });
  if (error) {
    console.error('calendar upsert error', error);
    return Response.redirect(`${APP_URL}/app/calendario?google=error`, 302);
  }
  return Response.redirect(`${APP_URL}/app/calendario?google=connected`, 302);
}

async function handleFreebusy(body: any) {
  const profileId = body?.profileId as string;
  const from = body?.from as string;
  const to = body?.to as string;
  if (!profileId || !from || !to) return json({ busy: [] });

  // Solo perfiles públicos con suscripción vigente y ventanas acotadas (máx. 45 días, alrededor de hoy)
  const fromMs = new Date(from).getTime();
  const toMs = new Date(to).getTime();
  const now = Date.now();
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs) || toMs <= fromMs) return json({ busy: [] });
  if (toMs - fromMs > 45 * 24 * 60 * 60 * 1000) return json({ busy: [] });
  if (fromMs < now - 35 * 24 * 60 * 60 * 1000 || toMs > now + 75 * 24 * 60 * 60 * 1000) return json({ busy: [] });

  const { data: profile } = await admin
    .from('profiles')
    .select('id, role, onboarded, plan_status, trial_ends_at, subscription_paid_until')
    .eq('id', profileId)
    .maybeSingle();
  if (!profile || profile.role !== 'psychologist' || !profile.onboarded) return json({ busy: [] });
  const active =
    profile.plan_status !== 'suspended' &&
    ((profile.plan_status === 'trial' && new Date(profile.trial_ends_at).getTime() > now) ||
      (profile.plan_status === 'active' && profile.subscription_paid_until && new Date(profile.subscription_paid_until).getTime() > now));
  if (!active) return json({ busy: [] });

  const accessToken = await getAccessToken(profileId);
  if (!accessToken) return json({ busy: [] });
  const { data: conn } = await admin.from('calendar_connections').select('calendar_id').eq('profile_id', profileId).maybeSingle();
  const calendarId = encodeURIComponent(conn?.calendar_id || 'primary');
  const params = new URLSearchParams({ timeMin: from, timeMax: to, singleEvents: 'true', orderBy: 'startTime', timeZone: 'America/Santiago' });
  let res: Response;
  try {
    res = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events?${params.toString()}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(2000),
    });
  } catch (error) {
    console.error('Google freebusy timeout/error', error);
    return json({ busy: [] });
  }
  if (!res.ok) {
    console.error('Google freebusy error', res.status, await res.text());
    return json({ busy: [] });
  }
  const data = await res.json();
  const busy = (data.items ?? [])
    .filter((item: any) => item.status !== 'cancelled' && (item.transparency ?? 'opaque') === 'opaque')
    .map((item: any) => ({
      startsAt: item.start?.dateTime ?? (item.start?.date ? `${item.start.date}T00:00:00-03:00` : null),
      endsAt: item.end?.dateTime ?? (item.end?.date ? `${item.end.date}T00:00:00-03:00` : null),
      source: 'google',
    }))
    .filter((x: any) => x.startsAt && x.endsAt);
  return json({ busy });
}

async function googleEventPayload(appointment: any, profile: any) {
  const lines = [
    `Sesión de psicología — ${appointment.service_name} (${appointment.duration_min} min)`,
    `Paciente: ${appointment.patient_name} (${appointment.patient_email}${appointment.patient_phone ? ` · ${appointment.patient_phone}` : ''})`,
    `Profesional: ${profile?.full_name ?? ''}`,
  ];
  if (appointment.reason) lines.push(`Motivo: ${appointment.reason}`);
  lines.push('Reserva gestionada con AgendaPsi');
  return {
    summary: `Sesión de psicología — ${appointment.patient_name}`,
    description: lines.join('\n'),
    start: { dateTime: appointment.starts_at, timeZone: 'America/Santiago' },
    end: { dateTime: appointment.ends_at, timeZone: 'America/Santiago' },
    reminders: { useDefault: false, overrides: [{ method: 'email', minutes: 1440 }] },
    transparency: 'opaque',
  };
}

async function handleDisconnect(req: Request, body: any) {
  const user = await getUserFromRequest(req);
  if (!user?.profileId) return json({ error: 'No autenticado' }, 401);
  const profileId = (body?.profileId as string) || user.profileId;
  if (!user.service && user.profileId !== profileId) return json({ error: 'No autorizado' }, 403);
  const { error } = await admin
    .from('calendar_connections')
    .update({ connected: false, access_token: null, refresh_token: null, email: null, connected_at: null, last_sync_at: null })
    .eq('profile_id', profileId);
  if (error) return json({ error: 'No se pudo desconectar.' }, 500);
  await admin
    .from('calendar_sync_jobs')
    .update({ done_at: new Date().toISOString(), last_error: 'Desconectado por el usuario' })
    .eq('profile_id', profileId)
    .is('done_at', null);
  return json({ ok: true });
}

async function handleProcessOutbox(req: Request, body: any) {
  const user = await getUserFromRequest(req);
  if (!user) return json({ error: 'No autenticado' }, 401);
  const profileId = (body?.profileId as string) || user.profileId;
  if (!profileId) return json({ error: 'profileId requerido' }, 400);
  if (!user.service && user.profileId !== profileId) return json({ error: 'No autorizado' }, 403);

  const { data: jobs } = await admin
    .from('calendar_sync_jobs')
    .select('*')
    .eq('profile_id', profileId)
    .is('done_at', null)
    .lte('run_after', new Date().toISOString())
    .order('run_after', { ascending: true })
    .limit(20);
  if (!jobs || jobs.length === 0) return json({ processed: 0 });

  const accessToken = await getAccessToken(profileId);
  if (!accessToken) return json({ processed: 0, error: 'Google Calendar no está conectado.' });
  const { data: conn } = await admin.from('calendar_connections').select('calendar_id').eq('profile_id', profileId).maybeSingle();
  const calendarId = encodeURIComponent(conn?.calendar_id || 'primary');
  const { data: profile } = await admin.from('profiles').select('*').eq('id', profileId).maybeSingle();
  let processed = 0;

  for (const job of jobs) {
    try {
      if (job.action === 'delete') {
        if (job.appointment_id) {
          const { data: appt } = await admin.from('appointments').select('google_event_id').eq('id', job.appointment_id).maybeSingle();
          if (appt?.google_event_id) {
            const delRes = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events/${encodeURIComponent(appt.google_event_id)}`, {
              method: 'DELETE',
              headers: { Authorization: `Bearer ${accessToken}` },
            });
            if (!delRes.ok && delRes.status !== 404 && delRes.status !== 410) {
              throw new Error(`Google delete ${delRes.status}`);
            }
          }
        }
      } else if (job.appointment_id) {
        const { data: appt } = await admin.from('appointments').select('*').eq('id', job.appointment_id).maybeSingle();
        if (appt && appt.status !== 'confirmed') {
          // La cita ya no está confirmada (p.ej. se canceló antes de crear el evento): no crear/actualizar.
          if (appt.google_event_id) {
            const delRes = await fetch(
              `https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events/${encodeURIComponent(appt.google_event_id)}`,
              { method: 'DELETE', headers: { Authorization: `Bearer ${accessToken}` } },
            );
            if (!delRes.ok && delRes.status !== 404 && delRes.status !== 410) {
              throw new Error(`Google delete ${delRes.status}`);
            }
          }
        } else if (appt) {
          const payload = await googleEventPayload(appt, profile);
          if (job.action === 'create' || !appt.google_event_id) {
            const insRes = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events`, {
              method: 'POST',
              headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
              body: JSON.stringify(payload),
            });
            if (!insRes.ok) throw new Error(`Google create ${insRes.status}: ${await insRes.text()}`);
            const created = await insRes.json();
            await admin.from('appointments').update({ google_event_id: created.id }).eq('id', appt.id);
          } else {
            const updRes = await fetch(
              `https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events/${encodeURIComponent(appt.google_event_id)}`,
              {
                method: 'PATCH',
                headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
              },
            );
            if (!updRes.ok) throw new Error(`Google update ${updRes.status}: ${await updRes.text()}`);
          }
        }
      }
      await admin
        .from('calendar_sync_jobs')
        .update({ attempts: (job.attempts ?? 0) + 1, done_at: new Date().toISOString(), last_error: null })
        .eq('id', job.id);
      processed++;
    } catch (error) {
      const attempts = (job.attempts ?? 0) + 1;
      const backoffMinutes = Math.min(60, 2 ** attempts);
      const update: Record<string, unknown> = {
        attempts,
        last_error: error instanceof Error ? error.message : 'Error desconocido',
        run_after: new Date(Date.now() + backoffMinutes * 60_000).toISOString(),
      };
      if (attempts >= 5) update.done_at = new Date().toISOString();
      await admin.from('calendar_sync_jobs').update(update).eq('id', job.id);
    }
  }
  return json({ processed });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
  try {
    const url = new URL(req.url);
    if (req.method === 'GET' && url.pathname.endsWith('/callback')) return await handleCallback(req);
    if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);
    const body = await req.json().catch(() => ({}));
    const action = body?.action as string;
    if (action === 'connect') return await handleConnect(req);
    if (action === 'freebusy') return await handleFreebusy(body);
    if (action === 'disconnect') return await handleDisconnect(req, body);
    if (action === 'process_outbox') return await handleProcessOutbox(req, body);
    return json({ error: 'Acción desconocida.' }, 400);
  } catch (error) {
    console.error('google-calendar error', error);
    return json({ error: error instanceof Error ? error.message : 'Error inesperado' }, 500);
  }
});
