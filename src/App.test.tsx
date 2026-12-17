import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AppProvider } from './context/AppContext';
import { AppRoutes } from './App';
import { createDemoSource } from './data/demo';

function renderAt(path: string) {
  const source = createDemoSource({ storageKey: `agendapsi-app-test-${crypto.randomUUID()}` });
  return render(
    <AppProvider source={source}>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>
    </AppProvider>,
  );
}

describe('rutas generales', () => {
  it('muestra términos de uso', async () => {
    renderAt('/legal/terminos');
    expect(await screen.findByRole('heading', { name: /términos de uso/i })).toBeInTheDocument();
    expect(screen.getByText(/no presta servicios de salud/i)).toBeInTheDocument();
  });

  it('muestra política de privacidad', async () => {
    renderAt('/legal/privacidad');
    expect(await screen.findByRole('heading', { name: /política de privacidad/i })).toBeInTheDocument();
  });

  it('muestra 404 en rutas desconocidas', async () => {
    renderAt('/ruta/inexistente');
    expect(await screen.findByRole('heading', { name: /no encontramos esta página/i })).toBeInTheDocument();
  });

  it('muestra página no encontrada en un slug inexistente', async () => {
    renderAt('/slug-que-no-existe');
    expect(await screen.findByRole('heading', { name: /no encontramos esta página/i })).toBeInTheDocument();
  });
});
