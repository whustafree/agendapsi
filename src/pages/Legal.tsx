import { Link, useParams } from 'react-router-dom';
import { Logo } from '../components/ui';

export default function Legal() {
  const { doc } = useParams();
  const isTerms = doc === 'terminos';
  return (
    <div className="min-h-screen bg-mist">
      <header className="border-b border-ink/[0.06]">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-5 py-4">
          <Link to="/"><Logo /></Link>
          <Link to="/" className="text-sm text-ink-mute hover:text-ink">Volver al inicio</Link>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-5 py-12">
        <h1 className="text-4xl text-ink">{isTerms ? 'Términos de uso' : 'Política de privacidad'}</h1>
        <p className="mt-2 text-sm text-ink-mute">Última actualización: diciembre de 2026</p>
        {isTerms ? (
          <div className="prose prose-sm mt-8 max-w-none space-y-4 text-ink-soft">
            <p>AgendaPsi es una plataforma de software que entrega herramientas de agenda online y reserva de horas a profesionales de la psicología. AgendaPsi no presta servicios de salud, no diagnostica ni entrega indicaciones clínicas.</p>
            <p>El profesional es el único responsable de sus servicios, precios, atención clínica y del cobro de sus sesiones a los pacientes. AgendaPsi no intermedia ni procesa pagos de sesiones: el paciente paga directamente al profesional.</p>
            <p>La suscripción a AgendaPsi se cobra mensualmente por adelantado y se activa mediante transferencia bancaria confirmada por nuestro equipo. El período de prueba es de 14 días. Si la suscripción no se paga, la página pública deja de recibir reservas nuevas, pero se conservan las citas ya confirmadas y los datos de la cuenta.</p>
            <p>El uso indebido de la plataforma, la publicación de información falsa o la vulneración de la confidencialidad de los pacientes faculta a AgendaPsi para suspender la cuenta.</p>
          </div>
        ) : (
          <div className="prose prose-sm mt-8 max-w-none space-y-4 text-ink-soft">
            <p>AgendaPsi tratará los datos personales de profesionales y pacientes con la finalidad de operar la agenda, las reservas, los correos de confirmación y recordatorio, y la gestión de la suscripción.</p>
            <p>Los pacientes no crean una cuenta. Al reservar, sus datos (nombre, correo, teléfono opcional y motivo opcional) quedan disponibles solo para el profesional con quien reservaron. El motivo de consulta es opcional y nunca se muestra en la página pública.</p>
            <p>Los datos se almacenan en Supabase y se envían correos transaccionales mediante Resend. No compartimos datos con terceros fuera de los proveedores necesarios para operar el servicio.</p>
            <p>Puedes solicitar la eliminación o corrección de tus datos escribiendo a nuestro correo de contacto. Atendemos las solicitudes conforme a la legislación chilena de protección de datos personales.</p>
          </div>
        )}
        <Link to="/" className="mt-10 inline-block text-sm font-medium text-sage-700 hover:underline">← Volver a AgendaPsi</Link>
      </main>
    </div>
  );
}
