/**
 * @jest-environment jsdom
 */
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import AprovacaoDespesas from '@/components/admin/financeiro/AprovacaoDespesas';
import { ToastProvider } from '@/components/ui/Toast';

const despesa = (id: string, descricao: string) => ({
  id,
  descricao,
  valor: 1500,
  vencimento: '2026-12-30T15:00:00.000Z',
  status: 'AGUARDANDO_APROVACAO',
  comprovante: null,
  categoriaFinanceira: null,
  congregacao: { id: 'c1', nome: 'Sede' },
});

type Resp = { ok: boolean; status: number; json: () => Promise<unknown> };
const resp = (status: number, body: unknown): Resp => ({ ok: status < 400, status, json: async () => body });

function montar(fetchMock: jest.Mock) {
  (global as unknown as { fetch: unknown }).fetch = fetchMock;
  render(
    <ToastProvider>
      <AprovacaoDespesas />
    </ToastProvider>,
  );
}

describe('AprovacaoDespesas', () => {
  const originalFetch = global.fetch;
  afterEach(() => {
    (global as unknown as { fetch: unknown }).fetch = originalFetch;
  });

  it('recarrega a lista após aprovar', async () => {
    let listagens = 0;
    const fetchMock = jest.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'PATCH') return resp(200, { ok: true });
      listagens += 1;
      return resp(200, listagens === 1 ? [despesa('d1', 'Reforma do telhado')] : []);
    });
    montar(fetchMock);

    await screen.findByText('Reforma do telhado');
    fireEvent.click(screen.getByRole('button', { name: /Aprovar/ }));

    await waitFor(() => expect(screen.queryByText('Reforma do telhado')).not.toBeInTheDocument());
    expect(screen.getByText('Nenhuma despesa aguardando aprovação.')).toBeInTheDocument();
    const patch = fetchMock.mock.calls.find(([, i]) => (i as RequestInit | undefined)?.method === 'PATCH');
    expect(patch?.[0]).toContain('/api/financeiro/despesas-pendentes/d1/aprovar');
    expect(JSON.parse((patch?.[1] as RequestInit).body as string)).toEqual({ decisao: 'APROVAR' });
    expect(listagens).toBe(2);
  });

  it('não envia a rejeição sem motivo', async () => {
    const fetchMock = jest.fn(async (_url: string, _init?: RequestInit) => resp(200, [despesa('d1', 'Reforma do telhado')]));
    montar(fetchMock);

    await screen.findByText('Reforma do telhado');
    fireEvent.click(screen.getByRole('button', { name: /Rejeitar/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Confirmar rejeição' }));

    expect(await screen.findByText('Informe o motivo da rejeição.')).toBeInTheDocument();
    const patches = fetchMock.mock.calls.filter(([, i]) => (i as RequestInit | undefined)?.method === 'PATCH');
    expect(patches).toHaveLength(0);
  });

  it('mostra a mensagem da API no erro 403', async () => {
    const msg = 'Você não pode aprovar uma despesa que você mesmo solicitou.';
    const fetchMock = jest.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'PATCH') return resp(403, { error: msg });
      return resp(200, [despesa('d1', 'Reforma do telhado')]);
    });
    montar(fetchMock);

    await screen.findByText('Reforma do telhado');
    fireEvent.click(screen.getByRole('button', { name: /Aprovar/ }));

    expect(await screen.findByText(msg)).toBeInTheDocument();
    expect(screen.getByText('Reforma do telhado')).toBeInTheDocument();
  });
});
