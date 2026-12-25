/**
 * @jest-environment jsdom
 */
import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import RepassesSede from '@/components/admin/financeiro/RepassesSede';
import { ToastProvider } from '@/components/ui/Toast';

jest.mock('@/components/ui/UploadField', () => ({
  __esModule: true,
  default: () => <div data-testid="upload" />,
}));

const repasse = (id: string, status: 'PENDENTE' | 'PAGO', valor: number, anoMes = '2026-11') => ({
  id,
  organizacaoId: 'o1',
  sedeId: 's1',
  organizacao: { id: 'o1', nome: 'Igreja Norte' },
  sede: { id: 's1', nome: 'Sede Central' },
  anoMes,
  baseTipo: 'DIZIMO',
  base: valor * 10,
  percentual: 10,
  valor,
  status,
  pagoEm: status === 'PAGO' ? '2026-12-05T15:00:00.000Z' : null,
  comprovante: null,
});

type Resp = { ok: boolean; status: number; json: () => Promise<unknown> };
const resp = (status: number, body: unknown): Resp => ({ ok: status < 400, status, json: async () => body });

function montar(fetchMock: jest.Mock) {
  (global as unknown as { fetch: unknown }).fetch = fetchMock;
  render(
    <ToastProvider>
      <RepassesSede />
    </ToastProvider>,
  );
}

describe('RepassesSede', () => {
  const originalFetch = global.fetch;
  afterEach(() => {
    (global as unknown as { fetch: unknown }).fetch = originalFetch;
  });

  it('mostra os totais de pendente e pago somando o que a API devolve', async () => {
    const fetchMock = jest.fn(async (url: string) => {
      if (url.startsWith('/api/organizacoes')) return resp(200, [{ id: 'o1', nome: 'Igreja Norte' }]);
      return resp(200, [repasse('r1', 'PENDENTE', 100.1), repasse('r2', 'PENDENTE', 200.2), repasse('r3', 'PAGO', 50)]);
    });
    montar(fetchMock);

    await screen.findAllByText('Igreja Norte');
    const rodape = screen.getByText('Totais').closest('tr') as HTMLElement;
    expect(rodape.textContent).toContain('Pendente:');
    expect(rodape.textContent?.replace(/\s/g, ' ')).toMatch(/300,30/);
    expect(rodape.textContent?.replace(/\s/g, ' ')).toMatch(/50,00/);
  });

  it('recarrega a lista após pagar', async () => {
    let listagens = 0;
    const fetchMock = jest.fn(async (url: string, init?: RequestInit) => {
      if (url.startsWith('/api/organizacoes')) return resp(200, [{ id: 'o1', nome: 'Igreja Norte' }]);
      if (init?.method === 'PATCH') return resp(200, { ok: true });
      listagens += 1;
      return resp(200, listagens === 1 ? [repasse('r1', 'PENDENTE', 100)] : [repasse('r1', 'PAGO', 100)]);
    });
    montar(fetchMock);

    const botao = await screen.findByRole('button', { name: 'Pagar' });
    fireEvent.click(botao);
    fireEvent.click(await screen.findByRole('button', { name: /Confirmar pagamento/ }));

    await waitFor(() => expect(screen.queryByRole('button', { name: 'Pagar' })).not.toBeInTheDocument());
    expect(listagens).toBe(2);
    const patch = fetchMock.mock.calls.find(([, i]) => (i as RequestInit | undefined)?.method === 'PATCH');
    expect(patch?.[0]).toBe('/api/financeiro/repasses/r1/pagar');
    expect(JSON.parse((patch?.[1] as RequestInit).body as string)).toEqual({ dataPagamento: new Date().toISOString().slice(0, 10) });
  });

  it('mostra o motivo quando gerar o repasse retorna 400', async () => {
    const fetchMock = jest.fn(async (url: string, init?: RequestInit) => {
      if (url.startsWith('/api/organizacoes')) return resp(200, [{ id: 'o1', nome: 'Igreja Norte' }]);
      if (init?.method === 'POST') return resp(400, { error: 'Feche o mês antes de gerar o repasse.' });
      return resp(200, []);
    });
    montar(fetchMock);

    await screen.findByText('Nenhum repasse encontrado');
    fireEvent.change(screen.getByLabelText('Mês fechado a gerar'), { target: { value: '2026-11' } });
    fireEvent.click(screen.getByRole('button', { name: /Gerar repasse de um mês fechado/ }));

    const alerta = await screen.findByRole('alert');
    expect(within(alerta).getByText('Feche o mês antes de gerar o repasse.')).toBeInTheDocument();
  });
});
