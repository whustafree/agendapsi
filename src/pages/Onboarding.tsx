import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, Plus, Trash2 } from 'lucide-react';
import { Alert, Button, Field, Input, Logo, Select, Textarea } from '../components/ui';
import { useApp } from '../context/AppContext';
import { isValidSlug, normalizeSlug } from '../domain/slug';
import { validateAvailabilityRules, validateServiceInput } from '../domain/availability';
import { weekdayLong } from '../lib/format';

interface ServiceDraft {
  name: string;
  durationMin: number;
  priceClp: number;
}

interface DayDraft {
  weekday: number;
  enabled: boolean;
  start: string;
  end: string;
}

const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

export default function Onboarding() {
  const { profile, source, refreshProfile } = useApp();
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const [fullName, setFullName] = useState(profile?.fullName ?? '');
  const [slug, setSlug] = useState(profile?.slug ?? '');
  const [specialty, setSpecialty] = useState(profile?.specialty ?? '');
  const [city, setCity] = useState(profile?.city ?? '');
  const [modality, setModality] = useState(profile?.modality || 'Sesiones online');
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [photoUrl, setPhotoUrl] = useState(profile?.photoUrl ?? '');
  const [paymentInstructions, setPaymentInstructions] = useState(profile?.paymentInstructions ?? '');

  const [services, setServices] = useState<ServiceDraft[]>([
    { name: 'Terapia individual', durationMin: 50, priceClp: 35000 },
  ]);
  const [days, setDays] = useState<DayDraft[]>(
    WEEKDAY_ORDER.map((weekday) => ({
      weekday,
      enabled: weekday >= 1 && weekday <= 5,
      start: '09:00',
      end: '13:00',
    })),
  );

  if (!profile) return null;

  function nextFromStep1() {
    const normalized = normalizeSlug(slug);
    if (!isValidSlug(normalized)) {
      setError(
        'El enlace público no es válido. Usa entre 3 y 50 caracteres (letras minúsculas, números y guiones) y no puede ser una palabra reservada.',
      );
      return;
    }
    if (fullName.trim().length < 2) {
      setError('Ingresa tu nombre completo como aparecerá en tu página.');
      return;
    }
    if (specialty.trim().length < 2) {
      setError('Ingresa tu especialidad (por ejemplo, Psicóloga clínica).');
      return;
    }
    setError('');
    setStep(2);
  }

  function nextFromStep2() {
    if (services.length === 0) {
      setError('Agrega al menos un servicio.');
      return;
    }
    for (const svc of services) {
      const validation = validateServiceInput(svc);
      if (!validation.ok) {
        setError(validation.errors.join(' '));
        return;
      }
    }
    setError('');
    setStep(3);
  }

  async function finish() {
    const rules = days.filter((d) => d.enabled).map((d) => ({ weekday: d.weekday, start: d.start, end: d.end }));
    if (rules.length === 0) {
      setError('Activa al menos un día de atención.');
      return;
    }
    const validation = validateAvailabilityRules(rules);
    if (!validation.ok) {
      setError(validation.errors.join(' '));
      return;
    }
    setError('');
    setBusy(true);
    const createdServiceIds: string[] = [];
    try {
      const normalized = normalizeSlug(slug);
      // Primero guardamos el perfil pero sin publicarlo (onboarded=false) para no exponer una página incompleta.
      await source.updateProfile(profile!.id, {
        fullName,
        slug: normalized,
        specialty,
        city,
        modality,
        bio,
        photoUrl,
        paymentInstructions,
        onboarded: false,
      });
      for (const svc of services) {
        const created = await source.createService(profile!.id, {
          name: svc.name,
          durationMin: Number(svc.durationMin),
          priceClp: Number(svc.priceClp),
          active: true,
        });
        createdServiceIds.push(created.id);
      }
      await source.replaceAvailability(profile!.id, rules);
      // Recién cuando todo quedó creado publicamos la página.
      await source.updateProfile(profile!.id, { onboarded: true });
      await refreshProfile();
      navigate('/app', { replace: true });
    } catch (e) {
      // Limpiamos servicios parciales para que reintentar no duplique datos.
      for (const id of createdServiceIds) {
        try {
          await source.deleteService(id);
        } catch {
          // best effort
        }
      }
      setError(e instanceof Error ? e.message : 'No se pudo guardar tu agenda.');
    } finally {
      setBusy(false);
    }
  }

  function updateService(index: number, patch: Partial<ServiceDraft>) {
    setServices((prev) => prev.map((s, i) => (i === index ? { ...s, ...patch } : s)));
  }

  function updateDay(weekday: number, patch: Partial<DayDraft>) {
    setDays((prev) => prev.map((d) => (d.weekday === weekday ? { ...d, ...patch } : d)));
  }

  const previewSlug = normalizeSlug(slug) || 'tu-nombre';

  return (
    <div className="min-h-screen bg-mist">
      <header className="border-b border-ink/[0.06] bg-mist/85">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-5 py-4">
          <Logo />
          <span className="text-sm text-ink-mute">Configuración inicial</span>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-5 py-10">
        <ol className="mb-8 flex items-center gap-2 text-sm">
          {[
            { n: 1, label: 'Perfil' },
            { n: 2, label: 'Servicios' },
            { n: 3, label: 'Horarios' },
          ].map((s, i) => (
            <li key={s.n} className="flex flex-1 items-center gap-2">
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                  step > s.n
                    ? 'bg-sage-700 text-white'
                    : step === s.n
                      ? 'bg-sage-700 text-white'
                      : 'bg-ink/[0.08] text-ink-mute'
                }`}
              >
                {step > s.n ? <Check className="h-3.5 w-3.5" /> : s.n}
              </span>
              <span className={step === s.n ? 'font-medium text-ink' : 'text-ink-mute'}>{s.label}</span>
              {i < 2 && <span className="mx-1 h-px flex-1 bg-ink/10" aria-hidden />}
            </li>
          ))}
        </ol>

        <div className="card p-6 sm:p-8">
          {error && (
            <Alert tone="error" className="mb-6">
              {error}
            </Alert>
          )}

          {step === 1 && (
            <div>
              <h1 className="text-3xl text-ink">Perfil profesional</h1>
              <p className="mt-2 text-sm text-ink-soft">Estos datos se mostrarán en tu página pública de reservas.</p>
              <div className="mt-7 grid gap-5 sm:grid-cols-2">
                <Field label="Nombre completo" htmlFor="onboarding-name" className="sm:col-span-2">
                  <Input id="onboarding-name" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Dra. Ana Pérez" />
                </Field>
                <Field
                  label="Enlace público"
                  htmlFor="onboarding-slug"
                  hint="Solo letras minúsculas, números y guiones."
                  className="sm:col-span-2"
                >
                  <div className="flex items-center overflow-hidden rounded-xl border border-ink/10 bg-white shadow-sm focus-within:border-sage-500 focus-within:ring-2 focus-within:ring-sage-500/30">
                    <span className="hidden border-r border-ink/[0.06] bg-mist px-3 py-2.5 text-sm text-ink-mute sm:block">
                      agendapsi.cl/
                    </span>
                    <input
                      id="onboarding-slug"
                      value={slug}
                      onChange={(e) => setSlug(e.target.value)}
                      className="w-full border-0 bg-transparent px-3.5 py-2.5 text-sm focus:outline-none"
                      placeholder="dra-ana-perez"
                    />
                  </div>
                </Field>
                <Field label="Especialidad" htmlFor="onboarding-specialty">
                  <Input
                    id="onboarding-specialty"
                    value={specialty}
                    onChange={(e) => setSpecialty(e.target.value)}
                    placeholder="Psicóloga clínica"
                  />
                </Field>
                <Field label="Ciudad" htmlFor="onboarding-city">
                  <Input id="onboarding-city" value={city} onChange={(e) => setCity(e.target.value)} placeholder="Santiago · Providencia" />
                </Field>
                <Field label="Modalidad" htmlFor="onboarding-modality" className="sm:col-span-2">
                  <Select id="onboarding-modality" value={modality} onChange={(e) => setModality(e.target.value)}>
                    <option>Sesiones online</option>
                    <option>Sesiones presenciales</option>
                    <option>Sesiones online y presenciales</option>
                  </Select>
                </Field>
                <Field label="Sobre ti" htmlFor="onboarding-bio" className="sm:col-span-2" hint="Enfoque, a quién acompañas y cómo trabajas.">
                  <Textarea
                    id="onboarding-bio"
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Acompaño a personas adultas en procesos de ansiedad, estrés laboral y transiciones vitales…"
                  />
                </Field>
                <Field label="Instrucciones de pago para tus pacientes" htmlFor="onboarding-payment" className="sm:col-span-2" hint="Se muestran al paciente al confirmar su reserva. Puedes editarlas después.">
                  <Textarea
                    id="onboarding-payment"
                    value={paymentInstructions}
                    onChange={(e) => setPaymentInstructions(e.target.value)}
                    placeholder="Pago por transferencia a nombre de…"
                    className="min-h-[80px]"
                  />
                </Field>
                <Field label="URL de tu foto (opcional)" htmlFor="onboarding-photo" className="sm:col-span-2">
                  <Input id="onboarding-photo" value={photoUrl} onChange={(e) => setPhotoUrl(e.target.value)} placeholder="https://…" />
                </Field>
              </div>
              <div className="mt-8 flex items-center justify-between">
                <p className="text-xs text-ink-mute">Tu página quedará en: agendapsi.cl/{previewSlug}</p>
                <Button type="button" onClick={nextFromStep1}>
                  Continuar <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div>
              <h1 className="text-3xl text-ink">Servicios</h1>
              <p className="mt-2 text-sm text-ink-soft">Define las sesiones que tus pacientes podrán reservar.</p>
              <div className="mt-7 space-y-4">
                {services.map((svc, index) => (
                  <div key={index} className="rounded-2xl border border-ink/[0.08] bg-mist/50 p-4">
                    <div className="grid gap-4 sm:grid-cols-[1.4fr_0.7fr_0.9fr_auto] sm:items-end">
                      <Field label="Nombre del servicio" htmlFor={`svc-name-${index}`}>
                        <Input
                          id={`svc-name-${index}`}
                          value={svc.name}
                          onChange={(e) => updateService(index, { name: e.target.value })}
                          placeholder="Terapia individual"
                        />
                      </Field>
                      <Field label="Duración (min)" htmlFor={`svc-duration-${index}`}>
                        <Input
                          id={`svc-duration-${index}`}
                          type="number"
                          min={10}
                          max={240}
                          value={svc.durationMin}
                          onChange={(e) => updateService(index, { durationMin: Number(e.target.value) })}
                        />
                      </Field>
                      <Field label="Precio referencial (CLP)" htmlFor={`svc-price-${index}`}>
                        <Input
                          id={`svc-price-${index}`}
                          type="number"
                          min={0}
                          step={1000}
                          value={svc.priceClp}
                          onChange={(e) => updateService(index, { priceClp: Number(e.target.value) })}
                        />
                      </Field>
                      {services.length > 1 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-label="Eliminar servicio"
                          className="mb-0.5 text-red-600 hover:bg-red-50"
                          onClick={() => setServices((prev) => prev.filter((_, i) => i !== index))}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setServices((prev) => [...prev, { name: '', durationMin: 50, priceClp: 30000 }])}
                className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-sage-700 hover:underline"
              >
                <Plus className="h-4 w-4" /> Agregar otro servicio
              </button>
              <div className="mt-8 flex items-center justify-between">
                <Button type="button" variant="ghost" onClick={() => setStep(1)}>
                  <ArrowLeft className="h-4 w-4" /> Atrás
                </Button>
                <Button type="button" onClick={nextFromStep2}>
                  Continuar <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div>
              <h1 className="text-3xl text-ink">Disponibilidad</h1>
              <p className="mt-2 text-sm text-ink-soft">
                Marca los días y las horas en que atiendes. Los cupos se generan según la duración de cada servicio.
              </p>
              <div className="mt-7 space-y-2.5">
                {days.map((day) => (
                  <div
                    key={day.weekday}
                    className={`grid items-center gap-3 rounded-2xl border px-4 py-3 sm:grid-cols-[1.1fr_auto_auto] ${
                      day.enabled ? 'border-sage-200 bg-sage-50/50' : 'border-ink/[0.06] bg-mist/40'
                    }`}
                  >
                    <label className="flex cursor-pointer items-center gap-3 text-sm font-medium">
                      <input
                        type="checkbox"
                        checked={day.enabled}
                        onChange={(e) => updateDay(day.weekday, { enabled: e.target.checked })}
                        className="h-4 w-4 rounded border-ink/20 accent-sage-700"
                      />
                      {weekdayLong(day.weekday)}
                    </label>
                    <div className="flex items-center gap-2">
                      <label className="sr-only" htmlFor={`day-start-${day.weekday}`}>
                        Inicio {weekdayLong(day.weekday)}
                      </label>
                      <input
                        id={`day-start-${day.weekday}`}
                        type="time"
                        value={day.start}
                        disabled={!day.enabled}
                        onChange={(e) => updateDay(day.weekday, { start: e.target.value })}
                        className="field-input w-[110px] disabled:opacity-50"
                      />
                      <span className="text-ink-mute">–</span>
                      <label className="sr-only" htmlFor={`day-end-${day.weekday}`}>
                        Fin {weekdayLong(day.weekday)}
                      </label>
                      <input
                        id={`day-end-${day.weekday}`}
                        type="time"
                        value={day.end}
                        disabled={!day.enabled}
                        onChange={(e) => updateDay(day.weekday, { end: e.target.value })}
                        className="field-input w-[110px] disabled:opacity-50"
                      />
                    </div>
                    <span className="text-xs text-ink-mute sm:text-right">{day.enabled ? 'Atiende' : 'Libre'}</span>
                  </div>
                ))}
              </div>
              <div className="mt-8 flex items-center justify-between">
                <Button type="button" variant="ghost" onClick={() => setStep(2)}>
                  <ArrowLeft className="h-4 w-4" /> Atrás
                </Button>
                <Button type="button" onClick={() => void finish()} loading={busy}>
                  Crear mi agenda <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
