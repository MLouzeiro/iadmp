/**
 * @jest-environment jsdom
 */
import React from 'react';
import { render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { FechamentoMensalPanel } from '@/components/admin/financeiro/SaudeFinanceiraPanel';

jest.mock('@/hooks/useOrganizacoes', () => ({ useOrganizacoes: () => ({ organizacoes: [] }) }));
jest.mock('@/components/ui/Toast', () => ({ useToast: () => ({ show: jest.fn() }) }));

describe('FechamentoMensalPanel (saúde financeira)', () => {
  it('mostra o último mês fechado e os meses sem fechamento', () => {
    render(
      <FechamentoMensalPanel
        f={{
          ultimoFechado: { anoMes: '2026-10', fechadoEm: '2026-11-03T18:30:00.000Z', fechadoPor: 'Ana Tesoureira' },
          pendentes: [
            { anoMes: '2026-09', reaberto: true, reabertoEm: '2026-10-20T13:00:00.000Z', reabertoPor: 'Pr. Carlos', motivoReabertura: 'Oferta esquecida' },
            { anoMes: '2026-11', reaberto: false, reabertoEm: null, reabertoPor: null, motivoReabertura: null },
          ],
        }}
      />,
    );
    expect(screen.getByText(/Último mês fechado/).textContent).toMatch(/Out\/2026 em 03\/11\/2026.*por Ana Tesoureira/);
    const t = within(screen.getByRole('table', { name: 'Meses sem fechamento' }));
    expect(t.getByText('Set/2026').closest('tr')!.textContent).toMatch(/Reaberto.*20\/10\/2026.* por Pr\. Carlos — Oferta esquecida/);
    expect(t.getByText('Nov/2026').closest('tr')!.textContent).toContain('Não fechado');
  });

  it('em dia quando não há meses pendentes', () => {
    render(<FechamentoMensalPanel f={{ ultimoFechado: null, pendentes: [] }} />);
    expect(screen.getByText(/Nenhum mês fechado nos últimos 12 meses/)).toBeInTheDocument();
    expect(screen.getByText('Em dia')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('sem igreja selecionada', () => {
    render(<FechamentoMensalPanel f={null} />);
    expect(screen.getByText(/Selecione uma igreja/)).toBeInTheDocument();
  });
});
