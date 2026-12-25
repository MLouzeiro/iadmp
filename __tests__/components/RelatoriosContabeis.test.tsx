/**
 * @jest-environment jsdom
 */
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import RelatoriosContabeis from '@/components/admin/financeiro/RelatoriosContabeis';

type Resp = { ok: boolean; status: number; json: () => Promise<unknown> };
const resp = (status: number, body: unknown): Resp => ({ ok: status < 400, status, json: async () => body });

const base = {
  periodo: { inicio: '2026-11', fim: '2026-11' },
  organizacao: { id: 'o1', nome: 'Igreja Norte' },
  geradoEm: '2026-12-05T15:00:00.000Z',
};

const balancete = {
  ...base,
  tipo: 'balancete',
  dados: {
    contas: [{ codigo: '1.1', nome: 'Dízimos', entradas: 1500, saidas: 0, saldo: 1500 }],
    totais: { entradas: 1500, saidas: 400 },
    caixa: { saldoAnterior: 100, entradas: 1500, saidas: 400, saldoFinal: 1200 },
  },
};

const prestacao = (fechamento: unknown) => ({
  ...base,
  tipo: 'prestacao-contas',
  dados: {
    anoMes: '2026-11',
    fechamento,
    caixa: { saldoAnterior: 0, entradas: 10, saidas: 5, saldoFinal: 5 },
    resultado: { totalReceitas: 10, totalDespesas: 5, resultado: 5, situacao: 'SUPERAVIT' },
    repasses: [],
    despesasPagas: [],
    orcamentoXRealizado: [],
  },
});

function montar(fetchMock: jest.Mock) {
  (global as unknown as { fetch: unknown }).fetch = fetchMock;
  render(<RelatoriosContabeis />);
}

describe('RelatoriosContabeis', () => {
  const originalFetch = global.fetch;
  afterEach(() => {
    (global as unknown as { fetch: unknown }).fetch = originalFetch;
  });

  it('gera o balancete e mostra os totais da API', async () => {
    const fetchMock = jest.fn(async (_url: string) => resp(200, balancete));
    montar(fetchMock);
    fireEvent.change(screen.getByLabelText('Relatório'), { target: { value: 'balancete' } });
    fireEvent.click(screen.getByRole('button', { name: /Gerar/ }));

    expect(await screen.findByText('Totais')).toBeInTheDocument();
    expect(screen.getAllByText(/1\.500,00/).length).toBeGreaterThan(0);
    expect(screen.getByText(/1\.200,00/)).toBeInTheDocument();
    const url = fetchMock.mock.calls[0][0] as string;
    expect(url).toContain('tipo=balancete');
    expect(url).toContain('fim=');
  });

  it('mostra o erro da API', async () => {
    montar(jest.fn(async () => resp(400, { error: 'Período maior que 24 meses' })));
    fireEvent.click(screen.getByRole('button', { name: /Gerar/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Período maior que 24 meses');
  });

  it('avisa quando a prestação de contas é de mês aberto', async () => {
    montar(jest.fn(async () => resp(200, prestacao(null))));
    fireEvent.change(screen.getByLabelText('Relatório'), { target: { value: 'prestacao-contas' } });
    expect(screen.queryByLabelText('Mês final')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Gerar/ }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/não está fechado/));
  });

  it('não avisa quando o mês está fechado', async () => {
    montar(jest.fn(async () => resp(200, prestacao({ status: 'FECHADO', saldoInicial: 0, saldoFinal: 5, fechadoEm: '2026-12-01T00:00:00.000Z' }))));
    fireEvent.change(screen.getByLabelText('Relatório'), { target: { value: 'prestacao-contas' } });
    fireEvent.click(screen.getByRole('button', { name: /Gerar/ }));
    await screen.findByText('Orçamento x realizado');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
