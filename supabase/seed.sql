-- Datos iniciales de la plataforma
insert into public.platform_settings (
  id, bank_name, account_type, account_number, holder_name, holder_rut, holder_email, transfer_note
) values (
  1,
  'Banco de Chile',
  'Cuenta Corriente',
  '00123456789',
  'AgendaPsi SpA',
  '77.123.456-7',
  'pagos@agendapsi.cl',
  'Transfiere $9.900 CLP y envía el comprobante a pagos@agendapsi.cl indicando el correo de tu cuenta. Activamos tu suscripción en menos de 24 horas hábiles.'
) on conflict (id) do nothing;

-- Para convertir una cuenta en administrador, luego de registrarla en Supabase Auth:
-- update public.profiles set role = 'admin', onboarded = true, slug = 'administracion' where email = 'tu-correo@ejemplo.cl';
