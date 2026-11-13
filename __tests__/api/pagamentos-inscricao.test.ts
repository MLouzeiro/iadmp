/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET as pagamentosGET, POST as pagamentosPOST } from '@/app/api/inscricoes/[inscricaoId]/pagamentos/route';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { writeAudit } from '@/lib/audit';
import { prisma } from '@/lib/prisma';

const findUniqueInscricao = jest.fn();
const createEF = jest.fn();
const createPag = jest.fn();
const updateInscricao = jest.fn();

jest.mock('@/lib/prisma', () => ({
  prisma: {
    inscricao: {
      findUnique: (...a: unknown[]) => (globalThis as any).__findUniqueInscricao(...a),
      update: (...a: unknown[]) => (globalThis as any).__updateInscricao(...a),
    },
    eventoFinanceiro: { create: (...a: unknown[]) => (globalThis as any).__createEF(...a) },
    pagamento: { create: (...a: unknown[]) => (globalThis as any).__createPag(...a) },
    congregacao: { findFirst: jest.fn() },
  },
}));

(globalThis as any).__findUniqueInscricao = findUniqueInscricao;
(globalThis as any).__updateInscricao = updateInscricao;
(globalThis as any).__createEF = createEF;
(globalThis as any).__createPag = createPag;

jest.mock('@/lib/auth-helpers', () => ({
  requireAuth: jest.fn(),
  hasPermission: jest.fn(),
}));

jest.mock('@/lib/audit', () => ({
  writeAudit: jest.fn().mockResolvedValue(undefined),
}));

const mockAuth = requireAuth as jest.Mock;
const mockPerm = hasPermission as jest.Mock;

const INSCRICAO = {
  id: 'insc1',
  nome: 'Ana Silva',
  organizacaoId: 'org1',
  congregacaoId: 'cg1',
  eventoId: 'ev1',
  status: 'PENDENTE',
  valorPrevisto: '100',
  valorPago: '0',
  evento: { nome: 'Congresso de Jovens' },
};

const reqPost = () =>
  new NextRequest('http://localhost/api/inscricoes/insc1/pagamentos', {
    method: 'POST',
    body: JSON.stringify({ valor: 50, forma: 'PIX' }),
    headers: { 'Content-Type': 'application/json' },
  });

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.mockResolvedValue({
    id: 'u1',
    email: 'a@a.com',
    name: 'Financeiro',
    role: 'FINANCEIRO',
    congregacao: { id: 'cg1' },
  });
  mockPerm.mockResolvedValue(true);
  findUniqueInscricao.mockResolvedValue(INSCRICAO);
  (prisma.congregacao.findFirst as jest.Mock).mockResolvedValue({
    id: 'cg1',
    nome: 'Sede',
    organizacaoId: 'org1',
  });
  createEF.mockResolvedValue({ id: 'ef1' });
  createPag.mockResolvedValue({ id: 'pag1' });
  updateInscricao.mockResolvedValue({ id: 'insc1', valorPago: 50, status: 'PENDENTE' });
});

describe('GET /api/inscricoes/[inscricaoId]/pagamentos', () => {
  it('retorna 401 sem sessao', async () => {
    mockAuth.mockRejectedValue(new Error('UNAUTHORIZED'));
    const res = await pagamentosGET(new NextRequest('http://localhost/api/inscricoes/insc1/pagamentos'), {
      params: Promise.resolve({ inscricaoId: 'insc1' }),
    });
    expect(res.status).toBe(401);
  });

  it('retorna 403 sem eventos:visualizar', async () => {
    mockPerm.mockImplementation(async (_uid: string, modulo: string) => modulo !== 'eventos');
    const res = await pagamentosGET(new NextRequest('http://localhost/api/inscricoes/insc1/pagamentos'), {
      params: Promise.resolve({ inscricaoId: 'insc1' }),
    });
    expect(res.status).toBe(403);
  });

  it('retorna 404 para inscricao inexistente', async () => {
    findUniqueInscricao.mockResolvedValue(null);
    const res = await pagamentosGET(new NextRequest('http://localhost/api/inscricoes/xx/pagamentos'), {
      params: Promise.resolve({ inscricaoId: 'xx' }),
    });
    expect(res.status).toBe(404);
  });

  it('lista pagamentos da inscricao dentro do escopo', async () => {
    findUniqueInscricao.mockResolvedValue({ ...INSCRICAO, pagamentos: [{ id: 'pag1', valor: '50', forma: 'PIX', status: 'PAGO', dataPagamento: null, observacoes: null, createdAt: new Date().toISOString() }] });
    const res = await pagamentosGET(new NextRequest('http://localhost/api/inscricoes/insc1/pagamentos'), {
      params: Promise.resolve({ inscricaoId: 'insc1' }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(Array.isArray(body)).toBe(true);
    expect(body[0].id).toBe('pag1');
  });

  it('bloqueia inscricao de outra congregacao', async () => {
    findUniqueInscricao.mockResolvedValue({ ...INSCRICAO, congregacaoId: 'cg-outra', pagamentos: [] });
    const res = await pagamentosGET(new NextRequest('http://localhost/api/inscricoes/insc1/pagamentos'), {
      params: Promise.resolve({ inscricaoId: 'insc1' }),
    });
    expect(res.status).toBe(403);
    expect(writeAudit).toHaveBeenCalled();
  });
});

describe('POST /api/inscricoes/[inscricaoId]/pagamentos', () => {
  it('retorna 401 sem sessao', async () => {
    mockAuth.mockRejectedValue(new Error('UNAUTHORIZED'));
    const res = await pagamentosPOST(reqPost(), { params: Promise.resolve({ inscricaoId: 'insc1' }) });
    expect(res.status).toBe(401);
  });

  it('retorna 403 sem financeiro:criar', async () => {
    mockPerm.mockImplementation(async (_uid: string, modulo: string) => modulo !== 'financeiro');
    const res = await pagamentosPOST(reqPost(), { params: Promise.resolve({ inscricaoId: 'insc1' }) });
    expect(res.status).toBe(403);
  });

  it('rejeita valor invalido com 400', async () => {
    const req = new NextRequest('http://localhost/api/inscricoes/insc1/pagamentos', {
      method: 'POST',
      body: JSON.stringify({ valor: 0 }),
      headers: { 'Content-Type': 'application/json' },
    });
    const res = await pagamentosPOST(req, { params: Promise.resolve({ inscricaoId: 'insc1' }) });
    expect(res.status).toBe(400);
    expect(createPag).not.toHaveBeenCalled();
  });

  it('cria pagamento, lancamento ENTRADA/INSCRICAO e atualiza inscricao', async () => {
    const res = await pagamentosPOST(reqPost(), { params: Promise.resolve({ inscricaoId: 'insc1' }) });
    expect(res.status).toBe(201);

    const efData = createEF.mock.calls[0][0].data;
    expect(efData.generoMovimentacao).toBe('ENTRADA');
    expect(efData.categoria).toBe('INSCRICAO');
    expect(efData.valor).toBe(50);
    expect(efData.eventoId).toBe('ev1');
    expect(efData.congregacaoId).toBe('cg1');

    const pagData = createPag.mock.calls[0][0].data;
    expect(pagData.status).toBe('PAGO');
    expect(pagData.inscricaoId).toBe('insc1');
    expect(pagData.eventoFinanceiroId).toBe('ef1');
    expect(pagData.forma).toBe('PIX');

    const updData = updateInscricao.mock.calls[0][0].data;
    expect(updData.valorPago).toEqual({ increment: 50 });

    expect(writeAudit).toHaveBeenCalled();
  });

  it('confirma inscricao quando total pago atinge o previsto', async () => {
    findUniqueInscricao.mockResolvedValue({ ...INSCRICAO, valorPago: '50' });
    await pagamentosPOST(reqPost(), { params: Promise.resolve({ inscricaoId: 'insc1' }) });
    const updData = updateInscricao.mock.calls[0][0].data;
    expect(updData.status).toBe('CONFIRMADA');
  });

  it('bloqueia pagamento em inscricao cancelada', async () => {
    findUniqueInscricao.mockResolvedValue({ ...INSCRICAO, status: 'CANCELADA' });
    const res = await pagamentosPOST(reqPost(), { params: Promise.resolve({ inscricaoId: 'insc1' }) });
    expect(res.status).toBe(400);
    expect(createPag).not.toHaveBeenCalled();
  });
});
