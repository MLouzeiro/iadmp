/**
 * @jest-environment jsdom
 */
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import PrebendaPanel from '@/components/admin/financeiro/PrebendaPanel';
import { ToastProvider } from '@/components/ui/Toast';

const AVISO = 'Cálculo estimado: conferir com o contador antes de recolher.';

const beneficiarios = [
  { id: 'b1', nome: 'Pastor João', cpf: '***.982.247-**', tipo: 'PASTOR', dependentes: 2, reterInss: false, valorPadrao: 5000, ativo: true },
];

function simulacao(tabelaConferida: boolean) {
  return {
    calculo: {
      bruto: '5000.00',
      inss: '0.00',
      deducaoDependentes: '379.18',
      deducoesLegais: '379.18',
      descontoSimplificado: true,
      deducaoAplicada: '607.20',
      baseCalculo: '4392.80',
      aliquota: '22.50',
      irrfTabela: '313.04',
      redutor: '12.34',
      irrf: '300.70',
      liquido: '4699.30',
    },
    tabelaAno: 2026,
    tabelaConferida,
    aviso: AVISO,
  };
}

function mockFetch(tabelaConferida: boolean) {
  return jest.fn(async (url: string) => {
    const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
    if (url.startsWith('/api/financeiro/obrigacoes')) return ok({ ano: 2026, tabelaConferida, itens: [], aviso: '' });
    if (url.startsWith('/api/financeiro/prebenda/beneficiarios')) return ok(beneficiarios);
    if (url.startsWith('/api/financeiro/prebenda/simular')) return ok(simulacao(tabelaConferida));
    if (url.startsWith('/api/financeiro/prebenda/pagamentos')) return ok([]);
    if (url.startsWith('/api/financeiro/prebenda/tabelas')) return ok([]);
    return ok([]);
  });
}

async function preencherSimulacao() {
  render(
    <ToastProvider>
      <PrebendaPanel />
    </ToastProvider>,
  );
  const select = await screen.findByLabelText('Beneficiário');
  await screen.findByRole('option', { name: 'Pastor João' });
  fireEvent.change(select, { target: { value: 'b1' } });
  fireEvent.change(screen.getByLabelText('Data do pagamento'), { target: { value: '2026-05-10' } });
}

describe('PrebendaPanel', () => {
  const originalFetch = global.fetch;
  afterEach(() => {
    (global as unknown as { fetch: unknown }).fetch = originalFetch;
  });

  it('exibe o cálculo da simulação com os valores da API', async () => {
    (global as unknown as { fetch: unknown }).fetch = mockFetch(true);
    await preencherSimulacao();
    const calculo = await screen.findByLabelText('Cálculo da retenção', {}, { timeout: 3000 });
    expect(calculo).toHaveTextContent('Bruto');
    expect(calculo).toHaveTextContent('R$ 5.000,00');
    expect(calculo).toHaveTextContent('desconto simplificado');
    expect(calculo).toHaveTextContent('R$ 4.392,80');
    expect(calculo).toHaveTextContent('22,5%');
    expect(calculo).toHaveTextContent('R$ 313,04');
    expect(calculo).toHaveTextContent('R$ 12,34');
    expect(calculo).toHaveTextContent('R$ 300,70');
    expect(calculo).toHaveTextContent('Líquido a pagar');
    expect(calculo).toHaveTextContent('R$ 4.699,30');
  });

  it('mostra o aviso para conferir com o contador', async () => {
    (global as unknown as { fetch: unknown }).fetch = mockFetch(true);
    await preencherSimulacao();
    expect(await screen.findByText(new RegExp(AVISO), {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.queryByText(/ainda não conferida pelo contador/)).not.toBeInTheDocument();
  });

  it('alerta quando a tabela fiscal não foi conferida', async () => {
    (global as unknown as { fetch: unknown }).fetch = mockFetch(false);
    await preencherSimulacao();
    expect(
      await screen.findByText('Tabela fiscal de 2026 ainda não conferida pelo contador.', {}, { timeout: 3000 }),
    ).toBeInTheDocument();
  });

  it('mostra mensagem de acesso negado em 403', async () => {
    (global as unknown as { fetch: unknown }).fetch = jest.fn(async () => ({ ok: false, status: 403, json: async () => ({}) }));
    render(
      <ToastProvider>
        <PrebendaPanel />
      </ToastProvider>,
    );
    await waitFor(() => {
      expect(screen.getAllByText('Seu perfil não tem acesso à prebenda (exige financeiro:aprovar)').length).toBeGreaterThan(0);
    });
  });
});
