/**
 * @jest-environment node
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { writeAudit } from '@/lib/audit';
import { prisma } from '@/lib/prisma';
import { GET as calcularSaude } from '@/app/api/financeiro/saude/route';
import { POST } from '@/app/api/financeiro/consultor/route';
import { montarSnapshot, interpretarRespostaIA, inicioDoDiaFortaleza } from '@/lib/consultor-financeiro';

jest.mock('@/lib/auth-helpers', () => ({ requireAuth: jest.fn(), hasPermission: jest.fn() }));
jest.mock('@/lib/audit', () => ({ writeAudit: jest.fn().mockResolvedValue(undefined) }));
jest.mock('@/lib/prisma', () => ({ prisma: { auditLog: { count: jest.fn() } } }));
jest.mock('@/app/api/financeiro/saude/route', () => ({ GET: jest.fn() }));

// Resposta da saúde com dados que NÃO podem sair do sistema (nomes, e-mail, CPF, IDs).
const SAUDE = {
  escopo: { isMaster: false, congregacoes: [{ id: 'cong-1', nome: 'Congregação Vila Sarney', organizacaoId: 'org-a' }] },
  periodo: { mes: '2026-12' },
  saude: {
    kpis: { receitas: 5000, despesas: 6200, resultado: -1200, margem: -24, variacaoReceitas: -5, variacaoDespesas: 30, mediaReceitaHistorico: 5400, mediaDespesaHistorico: 5100 },
    score: { total: 42, nivel: 'ALERTA', nivelLabel: 'Alerta', criterios: [{ titulo: 'Reserva', status: 'ruim', valorFormatado: '0,5 mês', disponivel: true, explicacao: 'Tesoureiro João Silva (joao@igreja.org)' }] },
    reserva: { atual: 2500, metaMeses: 6, mesesCobertos: 0.5, falta: 28100 },
    concentracao: { percentual: 70, eventos: 3, disponivel: true },
    pendencias: { quantidade: 4, valorTotal: 1800, vencidasQuantidade: 2, vencidasValor: 900, despesas: [{ fornecedor: 'Maria Souza CPF 123.456.789-00' }] },
    projecao: { meses: [{ mes: '2027-01', receitaEstimada: 5400, despesaEstimada: 5100, saldoProjetado: -300, membroId: 'membro-xyz' }] },
  },
  orcamento: { totalPrevisto: 4000, totalRealizado: 4600, excedidos: 1, itens: [{ id: 'orc-1', categoriaNome: 'Energia', valorPrevisto: 400, realizado: 600, congregacaoNome: 'Congregação Vila Sarney' }] },
  comparativoCongregacoes: [{ nome: 'IADMP - Sede', receitas: 9000 }],
  saldoAcumulado: 2500,
};

const db = prisma as unknown as { auditLog: { count: jest.Mock } };
const post = (body?: unknown) =>
  new NextRequest('http://localhost/api/financeiro/consultor', { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) });
const respostaIA = (texto: string, extra: Record<string, unknown> = {}) =>
  new Response(JSON.stringify({ model: 'claude-haiku-5-5', stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: texto }], ...extra }), { status: 200 });

const ENV = process.env;
let fetchMock: jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  process.env = { ...ENV };
  delete process.env.ANTHROPIC_API_KEY;
  delete process.env.FINANCEIRO_CONSULTOR_MODEL;
  (requireAuth as jest.Mock).mockResolvedValue({ id: 'u-tes', role: 'FINANCEIRO' });
  (hasPermission as jest.Mock).mockResolvedValue(true);
  db.auditLog.count.mockResolvedValue(0);
  (calcularSaude as jest.Mock).mockImplementation(async () => NextResponse.json(SAUDE));
  fetchMock = jest.fn();
  global.fetch = fetchMock as unknown as typeof fetch;
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterAll(() => { process.env = ENV; });

describe('montarSnapshot', () => {
  it('não leva nomes, CPF, e-mail nem IDs', () => {
    const texto = JSON.stringify(montarSnapshot(SAUDE));
    for (const proibido of ['João', 'joao@', 'Maria', '123.456.789', 'membro-xyz', 'cong-1', 'org-a', 'orc-1', 'Vila Sarney', 'IADMP']) {
      expect(texto).not.toContain(proibido);
    }
    expect(texto).toContain('Energia');
    expect(montarSnapshot(SAUDE).despesasPendentes).toEqual({ quantidade: 4, valorTotal: 1800, vencidasQuantidade: 2, vencidasValor: 900 });
  });
});

describe('POST /api/financeiro/consultor', () => {
  it('sem chave: responde por regras, prioriza o urgente e não chama a API', async () => {
    const res = await POST(post({}));
    expect(res.status).toBe(200);
    const corpo = await res.json();
    expect(corpo.fonte).toBe('regras');
    expect(corpo.aviso).toMatch(/não substitui o contador/i);
    expect(corpo.dicas[0].prioridade).toBe('alta');
    expect(corpo.dicas.map((d: { titulo: string }) => d.titulo)).toEqual(expect.arrayContaining(['Contas vencidas', 'Mês no vermelho', 'Reserva baixa', 'Orçamento estourado']));
    expect(corpo.consultasRestantes).toBe(19);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(writeAudit).toHaveBeenCalledWith(expect.objectContaining({ acao: 'FINANCEIRO_CONSULTOR', detalhes: { fonte: 'regras', modelo: null, comPergunta: false } }));
  });

  it('com chave: usa a IA com o snapshot agregado e o modelo configurado', async () => {
    process.env.ANTHROPIC_API_KEY = 'chave-teste';
    process.env.FINANCEIRO_CONSULTOR_MODEL = 'claude-sonnet-5-5';
    fetchMock.mockResolvedValue(respostaIA('[alta] Pague as vencidas: Quite as 2 contas vencidas esta semana.\n[media] Reforce a reserva: Guarde 5% das entradas.'));
    const corpo = await (await POST(post({ pergunta: 'Como melhorar?' }))).json();
    expect(corpo.fonte).toBe('ia');
    expect(corpo.dicas).toEqual([
      { prioridade: 'alta', titulo: 'Pague as vencidas', texto: 'Quite as 2 contas vencidas esta semana.' },
      { prioridade: 'media', titulo: 'Reforce a reserva', texto: 'Guarde 5% das entradas.' },
    ]);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    expect(init.headers).toMatchObject({ 'x-api-key': 'chave-teste', 'anthropic-version': '2023-06-01' });
    const enviado = JSON.parse(init.body);
    expect(enviado.model).toBe('claude-sonnet-5-5');
    expect(enviado.messages[0].content).toContain('Como melhorar?');
    expect(enviado.messages[0].content).not.toContain('Vila Sarney');
  });

  it.each([
    ['erro HTTP', () => Promise.resolve(new Response('{}', { status: 529 }))],
    ['timeout/rede', () => Promise.reject(new Error('aborted'))],
    ['recusa', () => Promise.resolve(respostaIA('', { stop_reason: 'refusal' }))],
    ['fora do formato', () => Promise.resolve(respostaIA('Olá! Aqui vão dicas soltas.'))],
  ])('falha da IA (%s) → regras com 200', async (_nome, impl) => {
    process.env.ANTHROPIC_API_KEY = 'chave-teste';
    fetchMock.mockImplementation(impl);
    const res = await POST(post({}));
    expect(res.status).toBe(200);
    expect((await res.json()).fonte).toBe('regras');
  });

  it('acima do limite diário → 429, sem calcular nem auditar', async () => {
    db.auditLog.count.mockResolvedValue(20);
    const res = await POST(post({}));
    expect(res.status).toBe(429);
    expect(calcularSaude).not.toHaveBeenCalled();
    expect(writeAudit).not.toHaveBeenCalled();
    expect(db.auditLog.count).toHaveBeenCalledWith({ where: expect.objectContaining({ userId: 'u-tes', acao: 'FINANCEIRO_CONSULTOR' }) });
  });

  it('401 sem sessão, 403 sem permissão, 400 com pergunta longa', async () => {
    expect((await POST(post({ pergunta: 'x'.repeat(501) }))).status).toBe(400);
    (hasPermission as jest.Mock).mockResolvedValue(false);
    expect((await POST(post({}))).status).toBe(403);
    (requireAuth as jest.Mock).mockRejectedValue(new Error('UNAUTHORIZED'));
    expect((await POST(post({}))).status).toBe(401);
  });

  it('respeita o escopo da saúde: erro de lá é devolvido como está', async () => {
    (calcularSaude as jest.Mock).mockImplementation(async () => NextResponse.json({ error: 'Sem permissão' }, { status: 403 }));
    expect((await POST(post({}))).status).toBe(403);
  });
});

describe('utilitários', () => {
  it('interpretarRespostaIA aceita marcadores e "média"', () => {
    expect(interpretarRespostaIA('- [Média] Título: texto da dica.\nlinha solta')).toEqual([{ prioridade: 'media', titulo: 'Título', texto: 'texto da dica.' }]);
  });
  it('inicioDoDiaFortaleza: 02:00 UTC ainda é o dia anterior em Fortaleza', () => {
    expect(inicioDoDiaFortaleza(new Date('2026-12-25T02:00:00Z')).toISOString()).toBe('2026-12-24T03:00:00.000Z');
    expect(inicioDoDiaFortaleza(new Date('2026-12-25T15:00:00Z')).toISOString()).toBe('2026-12-25T03:00:00.000Z');
  });
});
