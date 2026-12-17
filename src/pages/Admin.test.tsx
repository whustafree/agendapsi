import { describe, it, expect } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { AppProvider } from '../context/AppContext';
import { AppRoutes } from '../App';
import { createDemoSource } from '../data/demo';
import type { DataSource } from '../data/types';

function makeSource(): DataSource {
  return createDemoSource({ storageKey: `agendapsi-admin-test-${crypto.randomUUID()}` });
}

function renderAt(path: string, source: DataSource) {
  return render(
    <AppProvider source={source}>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>
    </AppProvider>,
  );
}

describe('panel de administración', () => {
  it('lista psicólogos y activa 30 días registrando el pago manual', async () => {
    const user = userEvent.setup();
    const source = makeSource();
    await source.auth.signIn('admin@agendapsi.cl', 'admin1234');
    renderAt('/admin', source);

    expect(await screen.findByRole('heading', { name: /administración/i })).toBeInTheDocument();
    expect(await screen.findByText('Dra. Ana Pérez')).toBeInTheDocument();
    expect(screen.getAllByText('Prueba gratuita').length).toBeGreaterThan(0);

    await user.click(screen.getByRole('button', { name: /activar 30 días/i }));
    await user.type(screen.getByLabelText(/nota del pago/i), 'Transferencia 001');
    await user.click(screen.getByRole('button', { name: /confirmar activación/i }));

    await waitFor(async () => {
      const profiles = await source.adminListProfiles();
      const ana = profiles.find((p) => p.email === 'ana@agendapsi.cl');
      expect(ana?.planStatus).toBe('active');
      expect(ana?.subscriptionPaidUntil).toBeTruthy();
      const payments = await source.listPayments(ana!.id);
      expect(payments.some((p) => p.note === 'Transferencia 001' && p.amountClp === 9900)).toBe(true);
    });
    expect(await screen.findByText(/transferencia 001/i)).toBeInTheDocument();
  });

  it('bloquea el panel a un psicólogo y lo redirige a su panel', async () => {
    const source = makeSource();
    await source.auth.signIn('ana@agendapsi.cl', 'demo1234');
    renderAt('/admin', source);

    expect(await screen.findByText(/hola, dra\. ana/i)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /administración/i })).not.toBeInTheDocument();
  });

  it('permite guardar los datos bancarios para transferencias', async () => {
    const user = userEvent.setup();
    const source = makeSource();
    await source.auth.signIn('admin@agendapsi.cl', 'admin1234');
    renderAt('/admin/ajustes', source);

    expect(await screen.findByRole('heading', { name: /administración/i })).toBeInTheDocument();
    const bankInput = await screen.findByLabelText(/^banco$/i);
    expect(bankInput).toHaveValue('Banco de Chile');
    await user.clear(bankInput);
    await user.type(bankInput, 'Banco Santander');
    await user.click(screen.getByRole('button', { name: /guardar cambios/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/guardados/i);
    const settings = await source.getPlatformSettings();
    expect(settings.bankName).toBe('Banco Santander');
  });

  it('permite suspender y reactivar una cuenta', async () => {
    const user = userEvent.setup();
    const source = makeSource();
    await source.auth.signIn('admin@agendapsi.cl', 'admin1234');
    renderAt('/admin', source);
    await screen.findByText('Dra. Ana Pérez');

    await user.click(screen.getByRole('button', { name: /^suspender$/i }));
    await waitFor(async () => {
      const profiles = await source.adminListProfiles();
      expect(profiles.find((p) => p.email === 'ana@agendapsi.cl')?.planStatus).toBe('suspended');
    });
    expect(await screen.findByText('Suspendida')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /reactivar/i }));
    await waitFor(async () => {
      const profiles = await source.adminListProfiles();
      expect(profiles.find((p) => p.email === 'ana@agendapsi.cl')?.planStatus).toBe('active');
    });
  });
});
