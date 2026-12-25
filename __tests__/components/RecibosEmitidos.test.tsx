/**
 * @jest-environment jsdom
 */
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import RecibosEmitidos from '@/components/admin/financeiro/RecibosEmitidos';
import { ToastProvider } from '@/components/ui/Toast';

const recibo = (id: string, numero: string, status: 'EMITIDO' | 'CANCELADO', nome: string, valor: number) => ({
  id,
  numeroFormatado: numero,
  contribuinteNome: nome,
  valor,
  status,
  motivoCancelamento: status === 'CANCELADO' ? 'Erro de digitação' : null,
  createdAt: '2026-11-10T15:00:00.000Z',
});

type Resp = { ok: boolean; status: number; json: () => Promise<unknown> };
const resp = (status: number, body: unknown): Resp => ({ ok: status < 400, status, json: async () => body });

function montar(fetchMock: jest.Mock) {
  (global as unknown as { fetch: unknown }).fetch = fetchMock;
  render(
    <ToastProvider>
      <RecibosEmitidos />
    </ToastProvider>,
  );
}

describe('RecibosEmitidos', () => {
  const originalFetch = global.fetch;
  afterEach(() => {
    (global as unknown as { fetch: unknown }).fetch = originalFetch;
  });

  it('lista os recibos devolvidos pela API', async () => {
    montar(jest.fn(async () => resp(200, [
      recibo('r1', '000001/2026', 'EMITIDO', 'Maria Souza', 150),
      recibo('r2', '000002/2026', 'CANCELADO', 'João Lima', 80),
    ])));
    expect(await screen.findByText('000001/2026')).toBeInTheDocument();
    expect(screen.getByText('Maria Souza')).toBeInTheDocument();
    expect(screen.getByText('João Lima')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Cancelar/ })).toHaveLength(1);
  });

  it('mostra estado vazio', async () => {
    montar(jest.fn(async () => resp(200, [])));
    expect(await screen.findByText('Nenhum recibo encontrado')).toBeInTheDocument();
  });

  it('cancela com motivo via PATCH e recarrega a lista', async () => {
    let cancelado = false;
    const fetchMock = jest.fn(async (url: string, init?: { method?: string }) => {
      if (init?.method === 'PATCH') { cancelado = true; return resp(200, {}); }
      return resp(200, [recibo('r1', '000001/2026', cancelado ? 'CANCELADO' : 'EMITIDO', 'Maria Souza', 150)]);
    });
    montar(fetchMock);
    await screen.findByText('000001/2026');
    fireEvent.click(screen.getByRole('button', { name: /Cancelar/ }));
    fireEvent.change(await screen.findByLabelText('Motivo do cancelamento'), { target: { value: 'Valor incorreto' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar cancelamento' }));

    await waitFor(() => {
      const patch = fetchMock.mock.calls.find((c) => (c[1] as { method?: string } | undefined)?.method === 'PATCH');
      expect(patch?.[0]).toBe('/api/financeiro/recibos/r1/cancelar');
      expect(JSON.parse((patch?.[1] as { body: string }).body)).toEqual({ motivo: 'Valor incorreto' });
    });
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Cancelar$/ })).not.toBeInTheDocument());
    expect(fetchMock.mock.calls.filter((c) => !(c[1] as { method?: string } | undefined)?.method).length).toBeGreaterThanOrEqual(2);
  });

  it('exige motivo e mostra erro da API ao cancelar', async () => {
    const fetchMock = jest.fn(async (url: string, init?: { method?: string }) => {
      if (init?.method === 'PATCH') return resp(409, { error: 'Recibo já cancelado.' });
      return resp(200, [recibo('r1', '000001/2026', 'EMITIDO', 'Maria Souza', 150)]);
    });
    montar(fetchMock);
    await screen.findByText('000001/2026');
    fireEvent.click(screen.getByRole('button', { name: /Cancelar/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Confirmar cancelamento' }));
    expect(await screen.findByText(/Informe o motivo/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Motivo do cancelamento'), { target: { value: 'Teste' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar cancelamento' }));
    expect(await screen.findByText('Recibo já cancelado.')).toBeInTheDocument();
  });

  it('mostra o erro da API ao listar', async () => {
    montar(jest.fn(async () => resp(500, { error: 'Falha interna.' })));
    expect(await screen.findByText('Falha interna.')).toBeInTheDocument();
  });
});
