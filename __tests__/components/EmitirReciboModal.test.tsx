/**
 * @jest-environment jsdom
 */
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import EmitirReciboModal from '@/components/admin/financeiro/EmitirReciboModal';
import { ToastProvider } from '@/components/ui/Toast';

type Resp = { ok: boolean; status: number; json: () => Promise<unknown> };
const resp = (status: number, body: unknown): Resp => ({ ok: status < 400, status, json: async () => body });
const lancamento = { id: 'l1', descricao: 'Dízimo culto de domingo', valor: 150 };

function montar(fetchMock: jest.Mock) {
  (global as unknown as { fetch: unknown }).fetch = fetchMock;
  window.open = jest.fn();
  render(
    <ToastProvider>
      <EmitirReciboModal lancamento={lancamento} onClose={jest.fn()} />
    </ToastProvider>,
  );
}

describe('EmitirReciboModal', () => {
  const originalFetch = global.fetch;
  afterEach(() => {
    (global as unknown as { fetch: unknown }).fetch = originalFetch;
  });

  it('busca o membro pelo nome, preenche e envia o membroId', async () => {
    const fetchMock = jest.fn(async (url: string, init?: RequestInit) => {
      if (url.startsWith('/api/financeiro/recibos/membros')) return resp(200, [{ id: 'm1', nome: 'Maria da Silva' }]);
      if (init?.method === 'POST') return resp(201, { id: 'rec-1' });
      return resp(404, {});
    });
    montar(fetchMock);

    fireEvent.change(screen.getByLabelText('Nome do contribuinte'), { target: { value: 'mar' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Maria da Silva' }));

    expect(screen.getByLabelText('Nome do contribuinte')).toHaveValue('Maria da Silva');
    expect(screen.getByText('Membro vinculado ao recibo.')).toBeInTheDocument();
    expect(fetchMock.mock.calls[0][0]).toBe('/api/financeiro/recibos/membros?eventoFinanceiroId=l1&busca=mar');

    fireEvent.click(screen.getByRole('button', { name: 'Emitir recibo' }));
    await waitFor(() => expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(true));
    const [, init] = fetchMock.mock.calls.find(([, i]) => i?.method === 'POST')!;
    expect(JSON.parse(init!.body as string)).toEqual({ eventoFinanceiroId: 'l1', contribuinteNome: 'Maria da Silva', membroId: 'm1' });
  });

  it('editar o nome depois de escolher desfaz o vínculo; nome livre continua aceito', async () => {
    const fetchMock = jest.fn(async (url: string, init?: RequestInit) => {
      if (url.startsWith('/api/financeiro/recibos/membros')) return resp(200, url.includes('busca=mar') ? [{ id: 'm1', nome: 'Maria da Silva' }] : []);
      if (init?.method === 'POST') return resp(201, { id: 'rec-2' });
      return resp(404, {});
    });
    montar(fetchMock);

    const campo = screen.getByLabelText('Nome do contribuinte');
    fireEvent.change(campo, { target: { value: 'mar' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Maria da Silva' }));
    fireEvent.change(campo, { target: { value: 'Visitante Anônimo' } });
    expect(screen.queryByText('Membro vinculado ao recibo.')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Emitir recibo' }));
    await waitFor(() => expect(fetchMock.mock.calls.some(([, i]) => i?.method === 'POST')).toBe(true));
    const [, init] = fetchMock.mock.calls.find(([, i]) => i?.method === 'POST')!;
    expect(JSON.parse(init!.body as string)).toEqual({ eventoFinanceiroId: 'l1', contribuinteNome: 'Visitante Anônimo' });
  });
});
