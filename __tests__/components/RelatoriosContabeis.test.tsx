/**
 * @jest-environment jsdom
 */
import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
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

const prestacao = (fechamento: unknown, caixa = { saldoAnterior: 0, entradas: 10, saidas: 5, saldoFinal: 5 }) => ({
  ...base,
  tipo: 'prestacao-contas',
  dados: {
    anoMes: '2026-11',
    fechamento,
    caixa,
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

  it('balancete: mostra o fechamento dos meses antes das contas', async () => {
    const comFechamento = {
      ...balancete,
      dados: { ...balancete.dados, fechamentos: [{ anoMes: '2026-11', status: null }] },
    };
    montar(jest.fn(async () => resp(200, comFechamento)));
    fireEvent.change(screen.getByLabelText('Relatório'), { target: { value: 'balancete' } });
    fireEvent.click(screen.getByRole('button', { name: /Gerar/ }));
    const t = within(await screen.findByRole('table', { name: 'Fechamento dos meses' }));
    expect(t.getByText('Nov/2026').closest('tr')!.textContent).toContain('Não fechado');
    expect(screen.getByText('Fechamento do mês')).toBeInTheDocument();
    expect(screen.getByText(/Valores provisórios: meses não fechados/)).toBeInTheDocument();
  });

  it('livro caixa: mostra o fechamento dos meses antes dos lançamentos', async () => {
    const livro = {
      ...base,
      tipo: 'livro-caixa',
      dados: {
        saldoAnterior: 100, linhas: [], totalEntradas: 0, totalSaidas: 0, saldoFinal: 100,
        fechamentos: [{ anoMes: '2026-11', status: 'FECHADO', fechadoEm: '2026-12-02T18:30:00.000Z', fechadoPor: 'Ana Tesoureira', reabertoEm: null }],
      },
    };
    montar(jest.fn(async () => resp(200, livro)));
    fireEvent.change(screen.getByLabelText('Relatório'), { target: { value: 'livro-caixa' } });
    fireEvent.click(screen.getByRole('button', { name: /Gerar/ }));
    const t = within(await screen.findByRole('table', { name: 'Fechamento dos meses' }));
    expect(t.getByText('Nov/2026').closest('tr')!.textContent).toMatch(/Fechado.*02\/12\/2026.*Ana Tesoureira/);
    expect(screen.queryByText(/Valores provisórios/)).not.toBeInTheDocument();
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

  async function gerarPrestacao(dados: unknown) {
    montar(jest.fn(async () => resp(200, dados)));
    fireEvent.change(screen.getByLabelText('Relatório'), { target: { value: 'prestacao-contas' } });
    fireEvent.click(screen.getByRole('button', { name: /Gerar/ }));
    return within(await screen.findByRole('table', { name: 'Saldos do mês' }));
  }
  const linha = (t: ReturnType<typeof within>, rotulo: string) => t.getByText(rotulo).closest('tr')!.textContent;

  it('mês fechado: saldo inicial e final vêm do fechamento, com a data', async () => {
    const caixa = { saldoAnterior: 1000, entradas: 3450.3, saidas: 480.3, saldoFinal: 3970 };
    const t = await gerarPrestacao(prestacao({ status: 'FECHADO', saldoInicial: 1000, saldoFinal: 3970, fechadoEm: '2026-12-02T15:00:00.000Z' }, caixa));
    expect(linha(t, 'Saldo inicial')).toMatch(/1\.000,00/);
    expect(linha(t, '(+) Entradas')).toMatch(/3\.450,30/);
    expect(linha(t, '(−) Saídas')).toMatch(/480,30/);
    expect(linha(t, 'Saldo final')).toMatch(/3\.970,00/);
    expect(screen.getByText(/conforme o fechamento do mês em 02\/12\/2026/)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('mês aberto: saldos calculados pelos lançamentos, com a ressalva', async () => {
    const t = await gerarPrestacao(prestacao(null, { saldoAnterior: 250, entradas: 100, saidas: 30, saldoFinal: 320 }));
    expect(linha(t, 'Saldo inicial')).toMatch(/250,00/);
    expect(linha(t, 'Saldo final')).toMatch(/320,00/);
    expect(screen.getByText(/calculados pelos lançamentos/)).toBeInTheDocument();
  });

  it('fechamento diferente dos lançamentos atuais: mostra o fechamento e alerta', async () => {
    const t = await gerarPrestacao(prestacao(
      { status: 'FECHADO', saldoInicial: 1000, saldoFinal: 3970, fechadoEm: '2026-12-02T15:00:00.000Z' },
      { saldoAnterior: 1000, entradas: 3500, saidas: 480.3, saldoFinal: 4019.7 },
    ));
    expect(linha(t, 'Saldo final')).toMatch(/3\.970,00/);
    expect(screen.getByRole('alert')).toHaveTextContent(/4\.019,70/);
  });

  async function gerarFechamento(fechamento: unknown) {
    montar(jest.fn(async () => resp(200, prestacao(fechamento))));
    fireEvent.change(screen.getByLabelText('Relatório'), { target: { value: 'prestacao-contas' } });
    fireEvent.click(screen.getByRole('button', { name: /Gerar/ }));
    return within(await screen.findByRole('table', { name: 'Fechamento do mês' }));
  }

  it('fechamento: mês fechado mostra situação, data e responsável', async () => {
    const t = await gerarFechamento({ status: 'FECHADO', saldoInicial: 0, saldoFinal: 5, fechadoEm: '2026-12-02T18:30:00.000Z', fechadoPor: 'Ana Tesoureira', reabertoEm: null, reabertoPor: null, motivoReabertura: null });
    expect(linha(t, 'Situação')).toContain('Fechado');
    expect(linha(t, 'Fechado em')).toMatch(/02\/12\/2026/);
    expect(linha(t, 'Fechado por')).toContain('Ana Tesoureira');
    expect(t.queryByText('Reaberto em')).not.toBeInTheDocument();
    expect(screen.queryByText(/Valores provisórios/)).not.toBeInTheDocument();
  });

  it('fechamento: mês reaberto mostra quem reabriu e o motivo', async () => {
    const t = await gerarFechamento({
      status: 'ABERTO', saldoInicial: 0, saldoFinal: 5, fechadoEm: '2026-12-02T18:30:00.000Z', fechadoPor: 'Ana Tesoureira',
      reabertoEm: '2026-12-10T13:00:00.000Z', reabertoPor: 'Pr. Carlos', motivoReabertura: 'Oferta esquecida',
    });
    expect(linha(t, 'Situação')).toContain('Reaberto');
    expect(linha(t, 'Fechado anteriormente em')).toMatch(/02\/12\/2026/);
    expect(linha(t, 'Reaberto em')).toMatch(/10\/12\/2026/);
    expect(linha(t, 'Reaberto por')).toContain('Pr. Carlos');
    expect(linha(t, 'Motivo da reabertura')).toContain('Oferta esquecida');
    expect(screen.getByText(/Valores provisórios/)).toBeInTheDocument();
  });

  it('fechamento: mês nunca fechado', async () => {
    const t = await gerarFechamento(null);
    expect(linha(t, 'Situação')).toContain('Não fechado');
    expect(t.queryByText('Fechado por')).not.toBeInTheDocument();
    expect(screen.getByText(/Valores provisórios/)).toBeInTheDocument();
  });

  it('demonstração do resultado: mostra o fechamento de cada mês', async () => {
    const dre = {
      ...base,
      periodo: { inicio: '2026-10', fim: '2026-11' },
      tipo: 'demonstracao-resultado',
      dados: {
        receitas: [], despesas: [], totalReceitas: 0, totalDespesas: 0, resultado: 0, situacao: 'SUPERAVIT',
        fechamentos: [
          { anoMes: '2026-10', status: 'ABERTO', fechadoEm: '2026-11-02T18:30:00.000Z', fechadoPor: 'Ana Tesoureira', reabertoEm: '2026-11-10T13:00:00.000Z', reabertoPor: 'Pr. Carlos', motivoReabertura: 'Oferta esquecida' },
          { anoMes: '2026-11', status: 'FECHADO', fechadoEm: '2026-12-02T18:30:00.000Z', fechadoPor: 'Ana Tesoureira', reabertoEm: null, reabertoPor: null, motivoReabertura: null },
        ],
      },
    };
    montar(jest.fn(async () => resp(200, dre)));
    fireEvent.change(screen.getByLabelText('Relatório'), { target: { value: 'demonstracao-resultado' } });
    fireEvent.click(screen.getByRole('button', { name: /Gerar/ }));
    const t = within(await screen.findByRole('table', { name: 'Fechamento dos meses' }));
    expect(linha(t, 'Out/2026')).toMatch(/Reaberto.*Ana Tesoureira.*10\/11\/2026.*por Pr\. Carlos — Oferta esquecida/);
    expect(linha(t, 'Nov/2026')).toMatch(/Fechado.*02\/12\/2026.*Ana Tesoureira/);
    expect(screen.getByText(/Valores provisórios: meses não fechados/)).toBeInTheDocument();
  });
});
