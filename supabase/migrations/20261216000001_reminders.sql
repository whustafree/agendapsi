-- Marca de aviso de fin de prueba (usado por la función reminders)
alter table public.profiles add column if not exists trial_notice_sent_at timestamptz;
