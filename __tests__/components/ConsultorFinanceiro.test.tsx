/**
 * @jest-environment jsdom
 */
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import ConsultorFinanceiro from '@/components/admin/financeiro/ConsultorFinanceiro';

type Resp = { ok: boolean; status: number; json: () => Promise<unknown> };
const resp = (status: number, body: unknown): Resp => ({ ok: status < 400, status, json: async () => body });

const corpo = (fonte: 'ia' | 'regras') => ({
  fonte,
  modelo: fonte === 'ia' ? 'modelo-x' : null,
  dicas: [
    { prioridade: 'alta', titulo: 'Reduzir despesas fixas', texto: 'Renegocie contratos.' },
    { prioridade: 'baixa', titulo: 'Manter reserva', texto: 'Continue poupando.' },
  ],
  aviso: 'Orientação automática, não substitui o contador.',
  mes: '2026-12',
  consultasRestantes: 19,
  geradoEm: '2026-12-24T12:00:00.000Z',
});

function montar(fetchMock: jest.Mock) {
  (global as unknown as { fetch: unknown }).fetch = fetchMock;
  render(<ConsultorFinanceiro />);
}

describe('ConsultorFinanceiro', () => {
  const originalFetch = global.fetch;
  afterEach(() => {
    (global as unknown as { fetch: unknown }).fetch = originalFetch;
  });

  it('não chama a API ao montar', () => {
    const fetchMock = jest.fn();
    montar(fetchMock);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ['ia', 'Gerado por IA'],
    ['regras', 'Gerado por regras automáticas'],
  ] as const)('mostra as dicas e a origem (%s)', async (fonte, rotulo) => {
    const fetchMock = jest.fn(async () => resp(200, corpo(fonte)));
    montar(fetchMock);
    fireEvent.change(screen.getByLabelText(/Pergunte ao consultor/), { target: { value: 'Como economizar?' } });
    fireEvent.click(screen.getByRole('button', { name: /Pedir dicas/ }));

    expect(await screen.findByText('Reduzir despesas fixas')).toBeInTheDocument();
    expect(screen.getByText('Alta')).toBeInTheDocument();
    expect(screen.getByText('Baixa')).toBeInTheDocument();
    expect(screen.getByText(new RegExp(rotulo))).toBeInTheDocument();
    expect(screen.getByText(/Consultas restantes hoje: 19/)).toBeInTheDocument();
    expect(screen.getByText(/não substitui o contador/)).toBeInTheDocument();
    const init = fetchMock.mock.calls[0] as unknown as [string, { body: string }];
    expect(JSON.parse(init[1].body)).toEqual({ pergunta: 'Como economizar?' });
  });

  it('mostra carregando durante a consulta', async () => {
    let liberar: (r: Resp) => void = () => {};
    montar(jest.fn(() => new Promise<Resp>((res) => { liberar = res; })));
    fireEvent.click(screen.getByRole('button', { name: /Pedir dicas/ }));
    expect(screen.getByRole('button', { name: /Consultando/ })).toBeDisabled();
    liberar(resp(200, corpo('regras')));
    expect(await screen.findByText('Manter reserva')).toBeInTheDocument();
  });

  it('mostra a mensagem da API no erro 429', async () => {
    montar(jest.fn(async () => resp(429, { error: 'Limite diário de 20 consultas atingido.' })));
    fireEvent.click(screen.getByRole('button', { name: /Pedir dicas/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Limite diário de 20 consultas atingido.');
  });
});
