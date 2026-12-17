import { useEffect, useState } from 'react';
import { Alert, Button, Card, Field, Input, Spinner, Textarea } from '../../components/ui';
import { useApp } from '../../context/AppContext';
import type { PlatformSettings } from '../../data/types';

export default function Settings() {
  const { source } = useApp();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [form, setForm] = useState<PlatformSettings>({
    bankName: '',
    accountType: '',
    accountNumber: '',
    holderName: '',
    holderRut: '',
    holderEmail: '',
    transferNote: '',
  });

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const s = await source.getPlatformSettings();
        if (active) setForm(s);
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : 'No se pudo cargar la configuración.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [source]);

  function update<K extends keyof PlatformSettings>(key: K, value: PlatformSettings[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setSaved(false);
  }

  async function save() {
    setError('');
    setSaving(true);
    try {
      const updated = await source.adminUpdateSettings(form);
      setForm(updated);
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar la configuración.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="max-w-2xl p-6">
      <h2 className="text-2xl text-ink">Datos de transferencia</h2>
      <p className="mt-1 text-sm text-ink-soft">
        Esta información se muestra a los psicólogos en su página de Suscripción para que paguen el plan mensual.
      </p>
      {loading ? (
        <div className="flex justify-center py-10"><Spinner /></div>
      ) : (
        <div className="mt-6 space-y-4">
          {error && <Alert tone="error">{error}</Alert>}
          {saved && <Alert tone="success">Datos de transferencia guardados.</Alert>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Banco" htmlFor="settings-bank">
              <Input id="settings-bank" value={form.bankName} onChange={(e) => update('bankName', e.target.value)} />
            </Field>
            <Field label="Tipo de cuenta" htmlFor="settings-type">
              <Input id="settings-type" value={form.accountType} onChange={(e) => update('accountType', e.target.value)} />
            </Field>
            <Field label="Número de cuenta" htmlFor="settings-number">
              <Input id="settings-number" value={form.accountNumber} onChange={(e) => update('accountNumber', e.target.value)} />
            </Field>
            <Field label="Titular" htmlFor="settings-holder">
              <Input id="settings-holder" value={form.holderName} onChange={(e) => update('holderName', e.target.value)} />
            </Field>
            <Field label="RUT" htmlFor="settings-rut">
              <Input id="settings-rut" value={form.holderRut} onChange={(e) => update('holderRut', e.target.value)} />
            </Field>
            <Field label="Correo" htmlFor="settings-email">
              <Input id="settings-email" type="email" value={form.holderEmail} onChange={(e) => update('holderEmail', e.target.value)} />
            </Field>
          </div>
          <Field label="Nota de transferencia" htmlFor="settings-note" hint="Se muestra debajo de los datos bancarios.">
            <Textarea id="settings-note" value={form.transferNote} onChange={(e) => update('transferNote', e.target.value)} />
          </Field>
          <div className="flex justify-end">
            <Button type="button" loading={saving} onClick={() => void save()}>Guardar cambios</Button>
          </div>
        </div>
      )}
    </Card>
  );
}
