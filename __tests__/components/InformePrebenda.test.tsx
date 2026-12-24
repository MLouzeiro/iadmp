/**
 * @jest-environment jsdom
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import InformePage from '@/app/admin/financeiro/prebenda/informe/page';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn() }),
  useSearchParams: () => new URLSearchParams('ano=2025&beneficiarioId=b1'),
}));

describe('Informe de rendimentos da prebenda', () => {
  const originalFetch = global.fetch;
  afterEach(() => {
    (global as unknown as { fetch: unknown }).fetch = originalFetch;
  });

  it('renderiza os quadros e o aviso do contador', async () => {
    (global as unknown as { fetch: unknown }).fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        ano: 2025,
        fontePagadora: { nome: 'Igreja Sede', cnpj: null },
        beneficiario: { nome: 'Pastor João', cpf: '123.982.247-00', tipo: 'PASTOR' },
        meses: [{ mes: '2025-01', rendimentos: 5000, inss: 0, irrf: 300.7, pagamentos: 1 }],
        totais: { rendimentos: 5000, inss: 0, irrf: 300.7 },
        aviso: 'Conferir com o contador antes de entregar.',
        alertas: ['CNPJ da fonte pagadora ausente.'],
        observacoes: ['Valores em regime de caixa.'],
        emitidoEm: '2026-02-10T12:00:00.000Z',
      }),
    }));
    render(<InformePage />);
    expect(await screen.findByText('Igreja Sede')).toBeInTheDocument();
    expect(screen.getByText(/CNPJ não cadastrado/)).toBeInTheDocument();
    expect(screen.getByText('123.982.247-00')).toBeInTheDocument();
    expect(screen.getByText(/Conferir com o contador antes de entregar/)).toBeInTheDocument();
    expect(screen.getByText('CNPJ da fonte pagadora ausente.')).toBeInTheDocument();
    expect(screen.getByText('Valores em regime de caixa.')).toBeInTheDocument();
    expect(screen.getByText(/Emitido em/)).toBeInTheDocument();
  });
});
