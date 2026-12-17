import { useEffect, useState } from 'react';
import { Clock, Pencil, Plus, Trash2 } from 'lucide-react';
import { Alert, Badge, Button, Card, Field, Input, Modal, Spinner } from '../../components/ui';
import { useApp } from '../../context/AppContext';
import type { Service } from '../../data/types';
import { subscriptionState, isReadOnly } from '../../domain/subscription';
import { validateServiceInput } from '../../domain/availability';
import { formatCLP } from '../../lib/format';

export default function Services() {
  const { profile, source } = useApp();
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Service | null>(null);
  const [name, setName] = useState('');
  const [duration, setDuration] = useState('50');
  const [price, setPrice] = useState('35000');
  const [active, setActive] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Service | null>(null);
  const [deleting, setDeleting] = useState(false);

  const readOnly = profile ? isReadOnly(subscriptionState(profile, new Date())) : false;

  async function load() {
    if (!profile) return;
    try {
      setServices(await source.listServices(profile.id));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, source]);

  if (!profile) return null;

  function openCreate() {
    setEditing(null);
    setName('');
    setDuration('50');
    setPrice('35000');
    setActive(true);
    setError('');
    setModalOpen(true);
  }

  function openEdit(s: Service) {
    setEditing(s);
    setName(s.name);
    setDuration(String(s.durationMin));
    setPrice(String(s.priceClp));
    setActive(s.active);
    setError('');
    setModalOpen(true);
  }

  async function save() {
    const input = { name, durationMin: Number(duration), priceClp: Number(price), active };
    const validation = validateServiceInput(input);
    if (!validation.ok) {
      setError(validation.errors.join(' '));
      return;
    }
    setError('');
    setSaving(true);
    try {
      if (editing) await source.updateService(editing.id, input);
      else await source.createService(profile!.id, input);
      setModalOpen(false);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar el servicio.');
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await source.deleteService(deleteTarget.id);
      setDeleteTarget(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo eliminar el servicio.');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl text-ink sm:text-4xl">Servicios</h1>
          <p className="mt-2 text-sm text-ink-soft">Define las sesiones que tus pacientes pueden reservar en tu página.</p>
        </div>
        {!readOnly && (
          <Button type="button" onClick={openCreate}>
            <Plus className="h-4 w-4" /> Nuevo servicio
          </Button>
        )}
      </div>

      {readOnly && (
        <Alert tone="warning" className="mt-6">
          Tu cuenta está en modo solo lectura. Activa tu suscripción para editar tus servicios y recibir reservas nuevas.
        </Alert>
      )}

      <div className="mt-6 space-y-3">
        {loading && (
          <div className="flex justify-center py-16">
            <Spinner />
          </div>
        )}
        {!loading && services.length === 0 && (
          <Card className="p-10 text-center">
            <p className="text-sm font-medium text-ink">Aún no tienes servicios</p>
            <p className="mt-1 text-sm text-ink-soft">Crea tu primer servicio para que tus pacientes puedan reservar.</p>
          </Card>
        )}
        {!loading &&
          services.map((s) => (
            <Card key={s.id} className="flex flex-wrap items-center justify-between gap-4 p-5">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-base font-semibold text-ink">{s.name}</p>
                  <Badge tone={s.active ? 'sage' : 'gray'}>{s.active ? 'Activo' : 'Inactivo'}</Badge>
                </div>
                <p className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-soft">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5" /> {s.durationMin} min
                  </span>
                  <span>Valor referencial <strong className="font-medium text-ink">{formatCLP(s.priceClp)}</strong></span>
                </p>
              </div>
              {!readOnly && (
                <div className="flex items-center gap-1">
                  <Button type="button" variant="ghost" size="sm" aria-label={`Editar ${s.name}`} onClick={() => openEdit(s)}>
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`Eliminar ${s.name}`}
                    className="text-red-600 hover:bg-red-50"
                    onClick={() => setDeleteTarget(s)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </Card>
          ))}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Editar servicio' : 'Nuevo servicio'}>
        <div className="space-y-4">
          {error && <Alert tone="error">{error}</Alert>}
          <Field label="Nombre del servicio" htmlFor="service-name">
            <Input id="service-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Terapia individual" />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Duración (min)" htmlFor="service-duration">
              <Input id="service-duration" type="number" min={10} max={240} value={duration} onChange={(e) => setDuration(e.target.value)} />
            </Field>
            <Field label="Precio referencial (CLP)" htmlFor="service-price">
              <Input id="service-price" type="number" min={0} step={1000} value={price} onChange={(e) => setPrice(e.target.value)} />
            </Field>
          </div>
          <label className="flex cursor-pointer items-center gap-3 text-sm text-ink-soft">
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="h-4 w-4 accent-sage-700" />
            Activo (visible en tu página pública)
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="button" onClick={() => void save()} loading={saving}>
              Guardar servicio
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} title="Eliminar servicio">
        <p className="text-sm text-ink-soft">
          ¿Seguro que quieres eliminar <span className="font-medium text-ink">{deleteTarget?.name}</span>? Las citas ya
          reservadas conservarán su información, pero el servicio dejará de mostrarse en tu página.
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => setDeleteTarget(null)}>
            Cancelar
          </Button>
          <Button type="button" variant="danger" loading={deleting} onClick={() => void confirmDelete()}>
            Eliminar
          </Button>
        </div>
      </Modal>
    </div>
  );
}
