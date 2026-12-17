// Supabase Edge Function: notify
// Envía correos transaccionales (Resend) para reservas, cancelaciones, recordatorios y avisos de transferencia.
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY') ?? '';
const EMAIL_FROM = Deno.env.get('EMAIL_FROM') ?? 'AgendaPsi <hola@agendapsi.cl>';
const APP_URL = Deno.env.get('APP_URL') ?? 'http://localhost:5173';

const admin = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('es-CL', {
      timeZone: 'America/Santiago',
      dateStyle: 'full',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function formatCLP(value: number): string {
  return new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 }).format(value);
}


async function authenticate(req: Request): Promise<{ service: boolean; userId: string | null }> {
  const header = req.headers.get('Authorization') ?? '';
  const token = header.replace(/^Bearer\s+/i, '').trim();
  if (!token) return { service: false, userId: null };
  if (token === SERVICE_ROLE) return { service: true, userId: null };
  try {
    const client = createClient(SUPABASE_URL, token, { auth: { persistSession: false } });
    const { data } = await client.auth.getUser(token);
    if (data.user) return { service: false, userId: data.user.id };
  } catch {
    // token inválido
  }
  return { service: false, userId: null };
}

async function claimNotification(dedupeKey: string): Promise<boolean> {
  const { error } = await admin.from('notification_log').insert({ dedupe_key: dedupeKey });
  if (error) {
    if (error.code === '23505') return false;
    console.error('notification_log error', error);
    return false;
  }
  return true;
}

async function sendEmail(to: string, subject: string, html: string) {
  if (!RESEND_API_KEY) {
    console.log('RESEND_API_KEY no configurada; correo omitido:', subject, '->', to);
    return;
  }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ from: EMAIL_FROM, to: [to], subject, html }),
  });
  if (!res.ok) {
    const text = await res.text();
    console.error('Resend error', res.status, text);
    throw new Error(`No se pudo enviar el correo (${res.status})`);
  }
}

function layout(title: string, body: string): string {
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:24px;background:#f6f7f4;font-family:Arial,Helvetica,sans-serif;color:#1c2a2a;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:16px;padding:28px;border:1px solid #e6ebe7;">
    <p style="margin:0 0 18px;font-size:18px;font-weight:700;color:#1f6f64;">AgendaPsi</p>
    <h1 style="margin:0 0 14px;font-size:22px;line-height:1.25;color:#1c2a2a;">${escapeHtml(title)}</h1>
    ${body}
    <p style="margin:24px 0 0;font-size:12px;color:#7b8a87;">AgendaPsi · Agenda online para psicólogos. Este correo se envió automáticamente, por favor no respondas a esta dirección.</p>
  </div>
</body></html>`;
}

async function loadAppointment(appointmentId: string) {
  const { data: appointment, error } = await admin.from('appointments').select('*').eq('id', appointmentId).maybeSingle();
  if (error || !appointment) throw new Error('Cita no encontrada.');
  const { data: profile } = await admin.from('profiles').select('*').eq('id', appointment.profile_id).single();
  if (!profile) throw new Error('Profesional no encontrado.');
  return { appointment, profile };
}

async function handleBookingCreated(appointmentId: string) {
  const { appointment, profile } = await loadAppointment(appointmentId);
  if (!(await claimNotification(`booking_created:${appointment.id}`))) return;
  const dateText = formatDate(appointment.starts_at);
  const cancelUrl = `${APP_URL}/cancelar/${appointment.cancel_token}`;

  const patientRows = [
    `<p style="margin:0 0 12px;font-size:15px;line-height:1.6;">Hola ${escapeHtml(appointment.patient_name)}, tu hora con <strong>${escapeHtml(profile.full_name)}</strong> quedó confirmada.</p>`,
    `<div style="margin:16px 0;padding:16px;border-radius:12px;background:#f0f7f5;font-size:14px;line-height:1.7;">`,
    `<strong>Servicio:</strong> ${escapeHtml(appointment.service_name)} (${appointment.duration_min} min)<br>`,
    `<strong>Fecha y hora:</strong> ${escapeHtml(dateText)} (hora de Chile)<br>`,
    `<strong>Profesional:</strong> ${escapeHtml(profile.full_name)}<br>`,
    `<strong>Valor referencial:</strong> ${escapeHtml(formatCLP(appointment.price_clp))}`,
    `</div>`,
  ];
  if (profile.payment_instructions) {
    patientRows.push(
      `<p style="margin:0 0 8px;font-size:14px;font-weight:700;">Pago de la sesión</p>`,
      `<p style="margin:0 0 12px;font-size:14px;line-height:1.6;white-space:pre-line;">${escapeHtml(profile.payment_instructions)}</p>`,
      `<p style="margin:0 0 12px;font-size:12px;color:#7b8a87;">El pago lo recibes directamente con tu profesional. AgendaPsi no procesa el pago de sesiones.</p>`,
    );
  }
  patientRows.push(
    `<p style="margin:18px 0 0;font-size:14px;line-height:1.6;">¿No puedes asistir? Puedes <a href="${escapeHtml(cancelUrl)}" style="color:#1f6f64;">cancelar tu hora aquí</a> hasta 24 horas antes del inicio.</p>`,
  );
  await sendEmail(
    appointment.patient_email,
    `Reserva confirmada: ${appointment.service_name} — ${dateText}`,
    layout('Reserva confirmada', patientRows.join('')),
  );

  const proBody = [
    `<p style="margin:0 0 12px;font-size:15px;line-height:1.6;">Tienes una nueva reserva en tu agenda.</p>`,
    `<div style="margin:16px 0;padding:16px;border-radius:12px;background:#f0f7f5;font-size:14px;line-height:1.7;">`,
    `<strong>Paciente:</strong> ${escapeHtml(appointment.patient_name)}<br>`,
    `<strong>Correo:</strong> ${escapeHtml(appointment.patient_email)}${appointment.patient_phone ? `<br><strong>Teléfono:</strong> ${escapeHtml(appointment.patient_phone)}` : ''}<br>`,
    `<strong>Servicio:</strong> ${escapeHtml(appointment.service_name)} (${appointment.duration_min} min)<br>`,
    `<strong>Fecha y hora:</strong> ${escapeHtml(dateText)} (hora de Chile)`,
    appointment.reason ? `<br><strong>Motivo:</strong> ${escapeHtml(appointment.reason)}` : '',
    `</div>`,
    `<p style="margin:16px 0 0;font-size:14px;"><a href="${escapeHtml(APP_URL)}/app/agenda" style="color:#1f6f64;">Ver mi agenda</a></p>`,
  ].join('');
  await sendEmail(profile.email, `Nueva reserva: ${appointment.patient_name} — ${dateText}`, layout('Nueva reserva', proBody));
}

async function handleBookingCancelled(appointmentId: string) {
  const { appointment, profile } = await loadAppointment(appointmentId);
  if (!(await claimNotification(`booking_cancelled:${appointment.id}`))) return;
  const dateText = formatDate(appointment.starts_at);
  await sendEmail(
    profile.email,
    `Cita cancelada: ${appointment.patient_name} — ${dateText}`,
    layout(
      'Cita cancelada',
      `<p style="margin:0 0 12px;font-size:15px;line-height:1.6;">La cita de <strong>${escapeHtml(appointment.patient_name)}</strong> del ${escapeHtml(dateText)} fue cancelada y el cupo quedó disponible nuevamente.</p>`,
    ),
  );
  await sendEmail(
    appointment.patient_email,
    `Tu hora fue cancelada — ${dateText}`,
    layout(
      'Hora cancelada',
      `<p style="margin:0 0 12px;font-size:15px;line-height:1.6;">Tu hora de <strong>${escapeHtml(appointment.service_name)}</strong> con ${escapeHtml(profile.full_name)} del ${escapeHtml(dateText)} fue cancelada.</p><p style="margin:0;font-size:14px;line-height:1.6;">Si quieres agendar nuevamente, puedes reservar en <a href="${escapeHtml(APP_URL)}/${escapeHtml(profile.slug)}" style="color:#1f6f64;">tu página de reservas</a>.</p>`,
    ),
  );
}

async function handleBookingRescheduled(appointmentId: string) {
  const { appointment, profile } = await loadAppointment(appointmentId);
  if (!(await claimNotification(`booking_rescheduled:${appointment.id}:${appointment.starts_at}`))) return;
  const dateText = formatDate(appointment.starts_at);
  await sendEmail(
    appointment.patient_email,
    `Tu hora fue reprogramada — ${dateText}`,
    layout(
      'Hora reprogramada',
      `<p style="margin:0 0 12px;font-size:15px;line-height:1.6;">Tu sesión de <strong>${escapeHtml(appointment.service_name)}</strong> con ${escapeHtml(profile.full_name)} fue reprogramada para el <strong>${escapeHtml(dateText)}</strong> (hora de Chile).</p><p style="margin:0;font-size:14px;">Puedes cancelar hasta 24 horas antes en <a href="${escapeHtml(APP_URL)}/cancelar/${escapeHtml(appointment.cancel_token)}" style="color:#1f6f64;">este enlace</a>.</p>`,
    ),
  );
  await sendEmail(
    profile.email,
    `Cita reprogramada: ${appointment.patient_name} — ${dateText}`,
    layout(
      'Cita reprogramada',
      `<p style="margin:0 0 12px;font-size:15px;line-height:1.6;">La cita de <strong>${escapeHtml(appointment.patient_name)}</strong> fue movida al ${escapeHtml(dateText)}.</p>`,
    ),
  );
}

async function handleReminder(appointmentId: string) {
  const { appointment, profile } = await loadAppointment(appointmentId);
  if (appointment.status !== 'confirmed' || appointment.reminder_sent_at) return;
  const startsMs = new Date(appointment.starts_at).getTime();
  if (startsMs <= Date.now() || startsMs > Date.now() + 25 * 60 * 60 * 1000) return;
  const dateText = formatDate(appointment.starts_at);
  await sendEmail(
    appointment.patient_email,
    `Recordatorio: tu sesión es el ${dateText}`,
    layout(
      'Recordatorio de tu sesión',
      `<p style="margin:0 0 12px;font-size:15px;line-height:1.6;">Te recordamos tu sesión de <strong>${escapeHtml(appointment.service_name)}</strong> con ${escapeHtml(profile.full_name)} el <strong>${escapeHtml(dateText)}</strong> (hora de Chile).</p>${profile.payment_instructions ? `<p style="margin:0 0 12px;font-size:13px;line-height:1.6;color:#4a5a58;white-space:pre-line;"><strong>Pago de la sesión:</strong> ${escapeHtml(profile.payment_instructions)}</p>` : ''}<p style="margin:0;font-size:14px;">Si no puedes asistir, cancela en <a href="${escapeHtml(APP_URL)}/cancelar/${escapeHtml(appointment.cancel_token)}" style="color:#1f6f64;">este enlace</a>.</p>`,
    ),
  );
  await admin.from('appointments').update({ reminder_sent_at: new Date().toISOString() }).eq('id', appointment.id);
}

async function handleTransferReported(profileId: string) {
  const { data: profile } = await admin.from('profiles').select('*').eq('id', profileId).maybeSingle();
  if (!profile) throw new Error('Perfil no encontrado.');
  const { data: admins } = await admin.from('profiles').select('email').eq('role', 'admin');
  const body = [
    `<p style="margin:0 0 12px;font-size:15px;line-height:1.6;"><strong>${escapeHtml(profile.full_name)}</strong> (${escapeHtml(profile.email)}) marcó “Ya transferí”.</p>`,
    `<p style="margin:0 0 12px;font-size:14px;">Nota: ${escapeHtml(profile.transfer_note || 'Sin nota')}</p>`,
    `<p style="margin:0;font-size:14px;"><a href="${escapeHtml(APP_URL)}/admin" style="color:#1f6f64;">Revisar en el panel de administración</a></p>`,
  ].join('');
  for (const adminRow of admins ?? []) {
    if (adminRow.email) await sendEmail(adminRow.email, `Aviso de transferencia: ${profile.full_name}`, layout('Aviso de transferencia', body));
  }
}

async function handleTrialEnding(profileId: string) {
  const { data: profile } = await admin.from('profiles').select('*').eq('id', profileId).maybeSingle();
  if (!profile) throw new Error('Perfil no encontrado.');
  const body = [
    `<p style="margin:0 0 12px;font-size:15px;line-height:1.6;">Tu prueba gratuita de AgendaPsi termina pronto.</p>`,
    `<p style="margin:0 0 12px;font-size:14px;line-height:1.6;">Para seguir recibiendo reservas, activa tu suscripción por transferencia desde <a href="${escapeHtml(APP_URL)}/app/suscripcion" style="color:#1f6f64;">tu página de Suscripción</a>.</p>`,
  ].join('');
  await sendEmail(profile.email, 'Tu prueba de AgendaPsi está por terminar', layout('Tu prueba está por terminar', body));
}

async function handleSubscriptionEnding(profileId: string) {
  const { data: profile } = await admin.from('profiles').select('*').eq('id', profileId).maybeSingle();
  if (!profile) throw new Error('Perfil no encontrado.');
  const body = [
    `<p style="margin:0 0 12px;font-size:15px;line-height:1.6;">Tu suscripción de AgendaPsi está por vencer.</p>`,
    `<p style="margin:0 0 12px;font-size:14px;line-height:1.6;">Para que tu página siga recibiendo reservas sin interrupciones, renueva por transferencia desde <a href="${escapeHtml(APP_URL)}/app/suscripcion" style="color:#1f6f64;">tu página de Suscripción</a>.</p>`,
  ].join('');
  await sendEmail(profile.email, 'Tu suscripción de AgendaPsi está por vencer', layout('Tu suscripción está por vencer', body));
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);
  try {
    const caller = await authenticate(req);
    const body = await req.json();
    const type = body?.type as string;

    const serviceOnly = ['reminder', 'trial_ending', 'subscription_ending', 'transfer_reported'];
    if (serviceOnly.includes(type) && !caller.service) {
      return json({ error: 'No autorizado' }, 401);
    }
    const publicBookingTypes = ['booking_created', 'booking_cancelled', 'booking_rescheduled'];
    if (!caller.service && !caller.userId && !publicBookingTypes.includes(type)) {
      return json({ error: 'No autorizado' }, 401);
    }

    switch (type) {
      case 'booking_created':
        await handleBookingCreated(String(body.appointmentId));
        break;
      case 'booking_cancelled':
        await handleBookingCancelled(String(body.appointmentId));
        break;
      case 'booking_rescheduled':
        await handleBookingRescheduled(String(body.appointmentId));
        break;
      case 'reminder':
        await handleReminder(String(body.appointmentId));
        break;
      case 'transfer_reported':
        await handleTransferReported(String(body.profileId));
        break;
      case 'trial_ending':
        await handleTrialEnding(String(body.profileId));
        break;
      case 'subscription_ending':
        await handleSubscriptionEnding(String(body.profileId));
        break;
      default:
        return json({ error: 'Tipo de notificación desconocido.' }, 400);
    }
    return json({ ok: true });
  } catch (error) {
    console.error('notify error', error);
    return json({ error: error instanceof Error ? error.message : 'Error inesperado' }, 500);
  }
});
