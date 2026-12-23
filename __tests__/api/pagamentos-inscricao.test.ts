/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET as pagamentosGET, POST as pagamentosPOST } from '@/app/api/inscricoes/[inscricaoId]/pagamentos/route';
import { POST as estornarPOST } from '@/app/api/inscricoes/[inscricaoId]/pagamentos/[pagamentoId]/estornar/route';
import { PATCH as inscricaoPATCH } from '@/app/api/eventos/[id]/inscricoes/[inscricaoId]/route';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { writeAudit } from '@/lib/audit';
import { prisma } from '@/lib/prisma';

const inscricaoFindUnique = jest.fn();
const inscricaoUpdate = jest.fn();
const efCreate = jest.fn();
const efAggregate = jest.fn();
const eventoUpdate = jest.fn();
const campanhaFindMany = jest.fn();
const campanhaUpdate = jest.fn();
const pagCreate = jest.fn();
const pagFindUnique = jest.fn();
const pagUpdate = jest.fn();

const gi = globalThis as unknown as Record<string, jest.Mock>;
gi.__inscricaoFindUnique = inscricaoFindUnique;
gi.__inscricaoUpdate = inscricaoUpdate;
gi.__efCreate = efCreate;
gi.__efAggregate = efAggregate;
gi.__eventoUpdate = eventoUpdate;
gi.__campanhaFindMany = campanhaFindMany;
gi.__campanhaUpdate = campanhaUpdate;
gi.__pagCreate = pagCreate;
gi.__pagFindUnique = pagFindUnique;
gi.__pagUpdate = pagUpdate;

jest.mock('@/lib/prisma', () => ({
  prisma: {
    $transaction: (fn: (tx: unknown) => unknown) => fn((globalThis as unknown as Record<string, unknown>).__tx),
    inscricao: {
      findUnique: (...a: unknown[]) => (globalThis as unknown as Record<string, jest.Mock>).__inscricaoFindUnique(...a),
      update: (...a: unknown[]) => (globalThis as unknown as Record<string, jest.Mock>).__inscricaoUpdate(...a),
    },
    eventoFinanceiro: {
      create: (...a: unknown[]) => (globalThis as unknown as Record<string, jest.Mock>).__efCreate(...a),
      aggregate: (...a: unknown[]) => (globalThis as unknown as Record<string, jest.Mock>).__efAggregate(...a),
    },
    evento: { update: (...a: unknown[]) => (globalThis as unknown as Record<string, jest.Mock>).__eventoUpdate(...a) },
    campanha: {
      findMany: (...a: unknown[]) => (globalThis as unknown as Record<string, jest.Mock>).__campanhaFindMany(...a),
      update: (...a: unknown[]) => (globalThis as unknown as Record<string, jest.Mock>).__campanhaUpdate(...a),
    },
    pagamento: {
      create: (...a: unknown[]) => (globalThis as unknown as Record<string, jest.Mock>).__pagCreate(...a),
      findUnique: (...a: unknown[]) => (globalThis as unknown as Record<string, jest.Mock>).__pagFindUnique(...a),
      update: (...a: unknown[]) => (globalThis as unknown as Record<string, jest.Mock>).__pagUpdate(...a),
    },
    congregacao: { findFirst: jest.fn() },
  },
}));

jest.mock('@/lib/auth-helpers', () => ({
  requireAuth: jest.fn(),
  hasPermission: jest.fn(),
}));

jest.mock('@/lib/audit', () => ({
  writeAudit: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('@/lib/tenant', () => ({
  assertOrgAccess: jest.fn().mockResolvedValue(undefined),
  ORG_FORBIDDEN: 'ORG_FORBIDDEN',
  orgForbiddenResponse: () => new Response(JSON.stringify({ error: 'Acesso negado' }), { status: 403 }),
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

const reqEstornar = () =>
  new NextRequest('http://localhost/api/inscricoes/insc1/pagamentos/pag1/estornar', {
    method: 'POST',
    body: JSON.stringify({ motivo: 'Pagamento duplicado' }),
    headers: { 'Content-Type': 'application/json' },
  });

const reqPatchConfirmar = () =>
  new NextRequest('http://localhost/api/eventos/ev1/inscricoes/insc1', {
    method: 'PATCH',
    body: JSON.stringify({ confirmarPagamento: true }),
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
  inscricaoFindUnique.mockResolvedValue(INSCRICAO);
  inscricaoUpdate.mockResolvedValue({ id: 'insc1', valorPago: 50, status: 'PENDENTE' });
  efCreate.mockResolvedValue({ id: 'ef1' });
  efAggregate.mockResolvedValue({ _sum: { valor: 50 } });
  eventoUpdate.mockResolvedValue({});
  campanhaFindMany.mockResolvedValue([]);
  pagCreate.mockResolvedValue({ id: 'pag1', valor: 50, forma: 'PIX', status: 'PAGO', eventoFinanceiroId: 'ef1' });
  pagFindUnique.mockResolvedValue(null);
  pagUpdate.mockResolvedValue({ id: 'pag1' });
  (prisma.congregacao.findFirst as jest.Mock).mockResolvedValue({
    id: 'cg1',
    nome: 'Sede',
    organizacaoId: 'org1',
  });
  (gi as unknown as Record<string, unknown>).__tx = {
    inscricao: { findUnique: inscricaoFindUnique, update: inscricaoUpdate },
    eventoFinanceiro: { create: efCreate, aggregate: efAggregate },
    fechamentoMensal: { findFirst: jest.fn().mockResolvedValue(null) },
    evento: { update: eventoUpdate },
    campanha: { findMany: campanhaFindMany, update: campanhaUpdate },
    pagamento: { create: pagCreate, findUnique: pagFindUnique, update: pagUpdate },
  };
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
    inscricaoFindUnique.mockResolvedValue(null);
    const res = await pagamentosGET(new NextRequest('http://localhost/api/inscricoes/xx/pagamentos'), {
      params: Promise.resolve({ inscricaoId: 'xx' }),
    });
    expect(res.status).toBe(404);
  });

  it('lista pagamentos da inscricao dentro do escopo', async () => {
    inscricaoFindUnique.mockResolvedValue({ ...INSCRICAO, pagamentos: [{ id: 'pag1', valor: '50', forma: 'PIX', status: 'PAGO', dataPagamento: null, observacoes: null, createdAt: new Date().toISOString() }] });
    const res = await pagamentosGET(new NextRequest('http://localhost/api/inscricoes/insc1/pagamentos'), {
      params: Promise.resolve({ inscricaoId: 'insc1' }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(Array.isArray(body)).toBe(true);
    expect(body[0].id).toBe('pag1');
  });

  it('bloqueia inscricao de outra congregacao', async () => {
    inscricaoFindUnique.mockResolvedValue({ ...INSCRICAO, congregacaoId: 'cg-outra', pagamentos: [] });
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
    expect(pagCreate).not.toHaveBeenCalled();
  });

  it('cria pagamento, lancamento ENTRADA/INSCRICAO e atualiza inscricao', async () => {
    const res = await pagamentosPOST(reqPost(), { params: Promise.resolve({ inscricaoId: 'insc1' }) });
    expect(res.status).toBe(201);

    const efData = efCreate.mock.calls[0][0].data;
    expect(efData.generoMovimentacao).toBe('ENTRADA');
    expect(efData.categoria).toBe('INSCRICAO');
    expect(efData.valor).toBe(50);
    expect(efData.eventoId).toBe('ev1');
    expect(efData.congregacaoId).toBe('cg1');

    const pagData = pagCreate.mock.calls[0][0].data;
    expect(pagData.status).toBe('PAGO');
    expect(pagData.inscricaoId).toBe('insc1');
    expect(pagData.eventoFinanceiroId).toBe('ef1');
    expect(pagData.forma).toBe('PIX');

    const updData = inscricaoUpdate.mock.calls[0][0].data;
    expect(updData.valorPago).toEqual({ increment: 50 });

    expect(writeAudit).toHaveBeenCalled();
  });

  it('recalcula totalReceitas do evento apos o pagamento', async () => {
    efAggregate.mockResolvedValue({ _sum: { valor: 150 } });
    await pagamentosPOST(reqPost(), { params: Promise.resolve({ inscricaoId: 'insc1' }) });
    expect(eventoUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'ev1' }, data: { totalReceitas: 150, totalDespesas: 150 } })
    );
  });

  it('confirma inscricao quando total pago atinge o previsto', async () => {
    inscricaoFindUnique.mockResolvedValue({ ...INSCRICAO, valorPago: '50' });
    await pagamentosPOST(reqPost(), { params: Promise.resolve({ inscricaoId: 'insc1' }) });
    const updData = inscricaoUpdate.mock.calls[0][0].data;
    expect(updData.status).toBe('CONFIRMADA');
  });

  it('bloqueia pagamento em inscricao cancelada', async () => {
    inscricaoFindUnique.mockResolvedValue({ ...INSCRICAO, status: 'CANCELADA' });
    const res = await pagamentosPOST(reqPost(), { params: Promise.resolve({ inscricaoId: 'insc1' }) });
    expect(res.status).toBe(400);
    expect(pagCreate).not.toHaveBeenCalled();
  });
});

describe('POST /api/inscricoes/[inscricaoId]/pagamentos/[pagamentoId]/estornar', () => {
  const PAGO = {
    id: 'pag1',
    status: 'PAGO',
    valor: '100',
    inscricaoId: 'insc1',
    inscricao: {
      id: 'insc1',
      nome: 'Ana Silva',
      eventoId: 'ev1',
      status: 'CONFIRMADA',
      valorPrevisto: '100',
      valorPago: '100',
      evento: { nome: 'Congresso de Jovens' },
    },
  };

  it('retorna 401 sem sessao', async () => {
    mockAuth.mockRejectedValue(new Error('UNAUTHORIZED'));
    const res = await estornarPOST(reqEstornar(), { params: Promise.resolve({ inscricaoId: 'insc1', pagamentoId: 'pag1' }) });
    expect(res.status).toBe(401);
  });

  it('retorna 403 sem financeiro:excluir', async () => {
    mockPerm.mockImplementation(async (_uid: string, modulo: string) => modulo !== 'financeiro');
    const res = await estornarPOST(reqEstornar(), { params: Promise.resolve({ inscricaoId: 'insc1', pagamentoId: 'pag1' }) });
    expect(res.status).toBe(403);
  });

  it('retorna 404 para pagamento inexistente', async () => {
    pagFindUnique.mockResolvedValue(null);
    const res = await estornarPOST(reqEstornar(), { params: Promise.resolve({ inscricaoId: 'insc1', pagamentoId: 'xx' }) });
    expect(res.status).toBe(404);
  });

  it('cria lancamento SAIDA com marcador e reduz valorPago', async () => {
    pagFindUnique.mockResolvedValue(PAGO);
    efAggregate.mockResolvedValue({ _sum: { valor: 0 } });

    const res = await estornarPOST(reqEstornar(), { params: Promise.resolve({ inscricaoId: 'insc1', pagamentoId: 'pag1' }) });
    expect(res.status).toBe(200);

    const saidaData = efCreate.mock.calls[0][0].data;
    expect(saidaData.generoMovimentacao).toBe('SAIDA');
    expect(saidaData.categoria).toBe('OUTRO');
    expect(saidaData.valor).toBe(100);
    expect(saidaData.observacoes).toBe('Estorno do pagamento pag1');
    expect(saidaData.eventoId).toBe('ev1');

    const updData = inscricaoUpdate.mock.calls[0][0].data;
    expect(updData.valorPago).toBe(0);
    expect(updData.status).toBe('PENDENTE');

    expect(pagUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'pag1' }, data: expect.objectContaining({ status: 'ESTORNADO' }) })
    );
    expect(eventoUpdate).toHaveBeenCalled();
  });

  it('estorno idempotente nao cria segunda saida', async () => {
    pagFindUnique.mockResolvedValue({ ...PAGO, status: 'ESTORNADO' });
    const res = await estornarPOST(reqEstornar(), { params: Promise.resolve({ inscricaoId: 'insc1', pagamentoId: 'pag1' }) });
    expect(res.status).toBe(200);
    expect(efCreate).not.toHaveBeenCalled();
  });
});

describe('PATCH /api/eventos/[id]/inscricoes/[inscricaoId] (confirmarPagamento PIX)', () => {
  const PENDENTE = { id: 'pag-px', status: 'PENDENTE', eventoFinanceiroId: null, valor: '100', forma: 'PIX' };

  it('quita pagamento pendente criando lancamento no livro-razao', async () => {
    inscricaoFindUnique.mockResolvedValue({ ...INSCRICAO, pagamentos: [PENDENTE] });
    pagFindUnique.mockResolvedValue({ ...PENDENTE, inscricao: INSCRICAO });
    inscricaoUpdate.mockResolvedValue({ id: 'insc1', status: 'CONFIRMADA' });

    const res = await inscricaoPATCH(reqPatchConfirmar(), { params: Promise.resolve({ id: 'ev1', inscricaoId: 'insc1' }) });
    expect(res.status).toBe(200);

    const efData = efCreate.mock.calls[0][0].data;
    expect(efData.generoMovimentacao).toBe('ENTRADA');
    expect(efData.categoria).toBe('INSCRICAO');
    expect(efData.valor).toBe(100);

    const updData = inscricaoUpdate.mock.calls[0][0].data;
    expect(updData.valorPago).toEqual({ increment: 100 });
    expect(updData.status).toBe('CONFIRMADA');
    expect(writeAudit).toHaveBeenCalled();
  });

  it('segunda confirmacao e idempotente: nao cria lancamento nem soma valorPago', async () => {
    inscricaoFindUnique.mockResolvedValue({ ...INSCRICAO, valorPago: '100', pagamentos: [{ ...PENDENTE, status: 'PAGO', eventoFinanceiroId: 'ef1' }] });
    pagFindUnique.mockResolvedValue({ ...PENDENTE, status: 'PAGO', eventoFinanceiroId: 'ef1' });
    inscricaoUpdate.mockResolvedValue({ id: 'insc1', status: 'CONFIRMADA' });

    const res = await inscricaoPATCH(reqPatchConfirmar(), { params: Promise.resolve({ id: 'ev1', inscricaoId: 'insc1' }) });
    expect(res.status).toBe(200);
    expect(efCreate).not.toHaveBeenCalled();

    const updData = inscricaoUpdate.mock.calls[0][0].data;
    expect(updData.status).toBe('CONFIRMADA');
    expect(updData.valorPago).toBeUndefined();
  });

  it('sem pagamento pendente apenas confirma inscricao', async () => {
    inscricaoFindUnique.mockResolvedValue({ ...INSCRICAO, pagamentos: [] });
    inscricaoUpdate.mockResolvedValue({ id: 'insc1', status: 'CONFIRMADA' });

    const res = await inscricaoPATCH(reqPatchConfirmar(), { params: Promise.resolve({ id: 'ev1', inscricaoId: 'insc1' }) });
    expect(res.status).toBe(200);
    expect(efCreate).not.toHaveBeenCalled();
  });
});
