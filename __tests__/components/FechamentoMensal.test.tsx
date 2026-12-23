/**
 * @jest-environment jsdom
 */
import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import FechamentoMensal from '@/components/admin/financeiro/FechamentoMensal';
import { ToastProvider } from '@/components/ui/Toast';

const base = {
  congregacaoId: 'c1',
  congregacao: { id: 'c1', nome: 'Sede' },
  saldoInicial: 100,
  totalEntradas: 500,
  totalSaidas: 200,
  saldoFinal: 400,
  fechadoEm: '2026-04-02T10:00:00.000Z',
  reabertoEm: null,
  motivoReabertura: null,
};
const lista = [
  { ...base, id: 'f1', anoMes: '2026-01', status: 'FECHADO' },
  { ...base, id: 'f2', anoMes: '2026-02', status: 'FECHADO' },
  { ...base, id: 'f3', anoMes: '2026-03', status: 'ABERTO', motivoReabertura: 'Correção de lançamento' },
];

function renderizar() {
  return render(
    <ToastProvider>
      <FechamentoMensal congregacaoId="c1" />
    </ToastProvider>,
  );
}

describe('FechamentoMensal', () => {
  const fetchMock = jest.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    (global as unknown as { fetch: unknown }).fetch = fetchMock;
  });

  it('renderiza a lista de fechamentos com badges', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => lista });
    renderizar();
    expect(await screen.findByText('Jan/2026')).toBeInTheDocument();
    expect(screen.getAllByText('Fechado')).toHaveLength(2);
    expect(screen.getByText('Reaberto')).toBeInTheDocument();
    expect(screen.getByText(/Correção de lançamento/)).toBeInTheDocument();
  });

  it('mostra Reabrir apenas no último mês fechado', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => lista });
    renderizar();
    await screen.findByText('Fev/2026');
    expect(screen.getAllByRole('button', { name: /Reabrir/ })).toHaveLength(1);
  });

  it('mostra o erro da API ao fechar o mês', async () => {
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        return { ok: false, status: 400, json: async () => ({ error: 'Feche primeiro o mês 2026-02' }) };
      }
      return { ok: true, status: 200, json: async () => lista };
    });
    renderizar();
    await screen.findByText('Jan/2026');
    fireEvent.change(screen.getByLabelText('Mês a fechar'), { target: { value: '2026-04' } });
    fireEvent.click(screen.getByRole('button', { name: /Fechar mês/ }));
    // confirmação do Toast
    const botoes = await screen.findAllByRole('button');
    const confirmar = botoes.filter((b) => /confirmar|sim|ok|fechar/i.test(b.textContent || '')).pop()!;
    fireEvent.click(confirmar);
    expect(await screen.findByText('Feche primeiro o mês 2026-02')).toBeInTheDocument();
  });
});
