import { useEffect, useState } from 'react';
import { Alert, Button, Card, Spinner } from '../../components/ui';
import { useApp } from '../../context/AppContext';
import { isReadOnly, subscriptionState } from '../../domain/subscription';
import { validateAvailabilityRules } from '../../domain/availability';
import { weekdayLong } from '../../lib/format';

interface DayDraft {
  weekday: number;
  enabled: boolean;
  start: string;
  end: string;
}

const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

function defaultDays(): DayDraft[] {
  return WEEKDAY_ORDER.map((weekday) => ({ weekday, enabled: false, start: '09:00', end: '13:00' }));
}

export default function Availability() {
  const { profile, source } = useApp();
  const [days, setDays] = useState<DayDraft[]>(defaultDays());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  const readOnly = profile ? isReadOnly(subscriptionState(profile, new Date())) : false;

  useEffect(() => {
    if (!profile) return;
    let active = true;
    (async () => {
      try {
        const rules = await source.listAvailability(profile.id);
        if (!active) return;
        setDays(
          WEEKDAY_ORDER.map((weekday) => {
            const dayRules = rules.filter((r) => r.weekday === weekday).sort((a, b) => a.start.localeCompare(b.start));
            const first = dayRules[0];
            return {
              weekday,
              enabled: dayRules.length > 0,
              start: first?.start ?? '09:00',
              end: first?.end ?? '13:00',
            };
          }),
        );
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [profile, source]);

  if (!profile) return null;

  function updateDay(weekday: number, patch: Partial<DayDraft>) {
    setDays((prev) => prev.map((d) => (d.weekday === weekday ? { ...d, ...patch } : d)));
    setSaved(false);
  }

  async function save() {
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
    setSaving(true);
    try {
      await source.replaceAvailability(profile!.id, rules);
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron guardar tus horarios.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl text-ink sm:text-4xl">Horarios</h1>
          <p className="mt-2 text-sm text-ink-soft">
            Define tus días y ventanas de atención en hora de Chile. Los cupos se generan según la duración de cada servicio.
          </p>
        </div>
        {!readOnly && (
          <Button type="button" loading={saving} onClick={() => void save()}>
            Guardar horarios
          </Button>
        )}
      </div>

      {readOnly && (
        <Alert tone="warning" className="mt-6">
          Tu cuenta está en modo solo lectura. Activa tu suscripción para modificar tus horarios.
        </Alert>
      )}
      {error && <Alert tone="error" className="mt-6">{error}</Alert>}
      {saved && <Alert tone="success" className="mt-6">Horarios guardados. Tus pacientes ya verán los cupos actualizados.</Alert>}

      <Card className="mt-6 p-5 sm:p-6">
        {loading ? (
          <div className="flex justify-center py-10"><Spinner /></div>
        ) : (
          <div className="space-y-2.5">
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
                    disabled={readOnly}
                    onChange={(e) => updateDay(day.weekday, { enabled: e.target.checked })}
                    className="h-4 w-4 rounded border-ink/20 accent-sage-700"
                  />
                  {weekdayLong(day.weekday)}
                </label>
                <div className="flex items-center gap-2">
                  <label className="sr-only" htmlFor={`avail-start-${day.weekday}`}>Inicio {weekdayLong(day.weekday)}</label>
                  <input
                    id={`avail-start-${day.weekday}`}
                    type="time"
                    value={day.start}
                    disabled={!day.enabled || readOnly}
                    onChange={(e) => updateDay(day.weekday, { start: e.target.value })}
                    className="field-input w-[110px] disabled:opacity-50"
                  />
                  <span className="text-ink-mute">–</span>
                  <label className="sr-only" htmlFor={`avail-end-${day.weekday}`}>Fin {weekdayLong(day.weekday)}</label>
                  <input
                    id={`avail-end-${day.weekday}`}
                    type="time"
                    value={day.end}
                    disabled={!day.enabled || readOnly}
                    onChange={(e) => updateDay(day.weekday, { end: e.target.value })}
                    className="field-input w-[110px] disabled:opacity-50"
                  />
                </div>
                <span className="text-xs text-ink-mute sm:text-right">{day.enabled ? 'Atiende' : 'Libre'}</span>
              </div>
            ))}
          </div>
        )}
      </Card>
      <p className="mt-4 text-xs text-ink-mute">
        Los feriados no se descuentan automáticamente en esta versión; puedes bloquear fechas puntuales desde Agenda → “Bloquear horario”.
      </p>
    </div>
  );
}
