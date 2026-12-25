/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { Prisma } from '@prisma/client';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { getEscopoOrganizacao } from '@/lib/escopo';
import { prisma } from '@/lib/prisma';
import { valorPorExtenso } from '@/lib/extenso';
import { emitirRecibo } from '@/lib/recibos';

jest.mock('@/lib/auth-helpers', () => ({
  requireAuth: jest.fn(),
  hasPermission: jest.fn(),
  requireSuperAdmin: jest.fn(),
  canAssignRole: jest.fn(),
  canManageOrganization: jest.fn(),
  getUserPermissions: jest.fn().mockResolvedValue([]),
  getUserOrganizations: jest.fn().mockResolvedValue([]),
}));
jest.mock('@/lib/audit', () => ({ writeAudit: jest.fn().mockResolvedValue(undefined) }));
jest.mock('@/lib/escopo', () => ({ ...jest.requireActual('@/lib/escopo'), getEscopoOrganizacao: jest.fn() }));

jest.mock('@/lib/prisma', () => {
  const m = () => jest.fn();
  const prisma: Record<string, unknown> = {
    eventoFinanceiro: { findUnique: m() },
    membro: { findFirst: m(), findMany: m() },
    documentoEmitido: { findFirst: m(), findMany: m(), findUnique: m(), create: m(), updateMany: m() },
    sequenciaDocumento: { upsert: m() },
    organizacao: { findUnique: m() },
    configuracoesIgreja: { findUnique: m() },
    configuracaoFinanceira: { findUnique: m() },
    auditLog: { create: m() },
  };
  prisma.$transaction = (fn: (tx: unknown) => unknown) => fn(prisma);
  return { prisma };
});

const db = prisma as unknown as Record<string, Record<string, jest.Mock>>;
const tesoureiro = { id: 'u-tes', role: 'FINANCEIRO' };
const dizimo = (extra: Record<string, unknown> = {}) => ({
  id: 'l1', organizacaoId: 'org-a', generoMovimentacao: 'ENTRADA', categoria: 'DIZIMO',
  valor: new Prisma.Decimal('1234.56'), quando: new Date('2026-12-06T15:00:00Z'), descricao: 'Dízimo de dezembro', ...extra,
});
function req(method: string, body?: unknown) {
  return new NextRequest('http://localhost/x', {
    method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  (requireAuth as jest.Mock).mockResolvedValue(tesoureiro);
  (hasPermission as jest.Mock).mockResolvedValue(true);
  (getEscopoOrganizacao as jest.Mock).mockResolvedValue({ user: tesoureiro, isMaster: false, organizacaoId: 'org-a' });
  db.eventoFinanceiro.findUnique.mockResolvedValue(dizimo());
  db.documentoEmitido.findFirst.mockResolvedValue(null);
  let ultimo = 0;
  db.sequenciaDocumento.upsert.mockImplementation(async () => ({ ultimo: ++ultimo }));
  db.documentoEmitido.create.mockImplementation(async ({ data }) => ({ id: `rec-${data.numero}`, createdAt: new Date(), updatedAt: new Date(), ...data }));
  db.documentoEmitido.updateMany.mockResolvedValue({ count: 1 });
});

describe('valorPorExtenso', () => {
  it('casos do plano e bordas', () => {
    expect(valorPorExtenso(1234.56)).toBe('mil duzentos e trinta e quatro reais e cinquenta e seis centavos');
    expect(valorPorExtenso(1)).toBe('um real');
    expect(valorPorExtenso(0.01)).toBe('um centavo');
    expect(valorPorExtenso(100)).toBe('cem reais');
    expect(valorPorExtenso(1100)).toBe('mil e cem reais');
    expect(valorPorExtenso(2015.5)).toBe('dois mil e quinze reais e cinquenta centavos');
    expect(valorPorExtenso(1_000_000)).toBe('um milhão de reais');
    expect(valorPorExtenso(1_200_000)).toBe('um milhão e duzentos mil reais');
    expect(valorPorExtenso(0)).toBe('zero real');
  });
});

describe('numeração (lib)', () => {
  it('números sequenciais sem lacunas nem duplicatas em emissões seguidas', async () => {
    const tx = db as never;
    const numeros: number[] = [];
    for (let i = 0; i < 5; i++) {
      const r = await emitirRecibo(tx, dizimo({ id: `l${i}` }), { userId: 'u', contribuinteNome: 'Maria' });
      numeros.push(r.numero);
    }
    expect(numeros).toEqual([1, 2, 3, 4, 5]);
    expect(db.sequenciaDocumento.upsert.mock.calls[0][0]).toMatchObject({
      where: { organizacaoId_tipo_ano: { organizacaoId: 'org-a', tipo: 'RECIBO', ano: 2026 } },
      update: { ultimo: { increment: 1 } },
    });
  });
});

describe('POST /api/financeiro/recibos', () => {
  it('emite o recibo do dízimo com número, valor e extenso', async () => {
    const { POST } = await import('@/app/api/financeiro/recibos/route');
    const res = await POST(req('POST', { eventoFinanceiroId: 'l1', contribuinteNome: 'Maria da Silva', contribuinteDocumento: '529.982.247-25' }));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body).toMatchObject({ numero: 1, ano: 2026, numeroFormatado: '000001/2026', valor: 1234.56, contribuinteDocumento: '52998224725', status: 'EMITIDO' });
    expect(body.valorExtenso).toBe('mil duzentos e trinta e quatro reais e cinquenta e seis centavos');
  });

  it('despesa ou outra categoria não gera recibo (400) e não consome número', async () => {
    db.eventoFinanceiro.findUnique.mockResolvedValue(dizimo({ generoMovimentacao: 'SAIDA', categoria: 'DESPESA' }));
    const { POST } = await import('@/app/api/financeiro/recibos/route');
    expect((await POST(req('POST', { eventoFinanceiroId: 'l1', contribuinteNome: 'Maria' }))).status).toBe(400);
    db.eventoFinanceiro.findUnique.mockResolvedValue(dizimo({ categoria: 'INSCRICAO' }));
    expect((await POST(req('POST', { eventoFinanceiroId: 'l1', contribuinteNome: 'Maria' }))).status).toBe(400);
    expect(db.sequenciaDocumento.upsert).not.toHaveBeenCalled();
  });

  it('um recibo ativo por lançamento', async () => {
    db.documentoEmitido.findFirst.mockResolvedValue({ id: 'rec-1', numero: 7, ano: 2026 });
    const { POST } = await import('@/app/api/financeiro/recibos/route');
    const res = await POST(req('POST', { eventoFinanceiroId: 'l1', contribuinteNome: 'Maria' }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/7\/2026/);
    expect(db.sequenciaDocumento.upsert).not.toHaveBeenCalled();
  });

  it('NFS-e → 400 "NFS-e não configurada", sem reservar número', async () => {
    const { POST } = await import('@/app/api/financeiro/recibos/route');
    const res = await POST(req('POST', { eventoFinanceiroId: 'l1', contribuinteNome: 'Maria', tipo: 'NFSE' }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/NFS-e não configurada/);
    expect(db.sequenciaDocumento.upsert).not.toHaveBeenCalled();
  });

  it('documento inválido → 400; lançamento de outra organização → 403', async () => {
    const { POST } = await import('@/app/api/financeiro/recibos/route');
    expect((await POST(req('POST', { eventoFinanceiroId: 'l1', contribuinteNome: 'Maria', contribuinteDocumento: '123' }))).status).toBe(400);
    db.eventoFinanceiro.findUnique.mockResolvedValue(dizimo({ organizacaoId: 'org-outra' }));
    expect((await POST(req('POST', { eventoFinanceiroId: 'l1', contribuinteNome: 'Maria' }))).status).toBe(403);
  });

  it('sem financeiro:recibos → 403; sem sessão → 401', async () => {
    (hasPermission as jest.Mock).mockResolvedValue(false);
    const { POST } = await import('@/app/api/financeiro/recibos/route');
    expect((await POST(req('POST', { eventoFinanceiroId: 'l1', contribuinteNome: 'Maria' }))).status).toBe(403);
    (requireAuth as jest.Mock).mockRejectedValue(new Error('UNAUTHORIZED'));
    expect((await POST(req('POST', { eventoFinanceiroId: 'l1', contribuinteNome: 'Maria' }))).status).toBe(401);
  });
});

describe('membro no recibo', () => {
  const busca = (qs: string) => new NextRequest(`http://localhost/api/financeiro/recibos/membros?${qs}`);

  it('POST com membro da igreja grava o vínculo; membro de outra igreja → 400', async () => {
    const { POST } = await import('@/app/api/financeiro/recibos/route');
    db.membro.findFirst.mockResolvedValue({ id: 'm1' });
    const res = await POST(req('POST', { eventoFinanceiroId: 'l1', contribuinteNome: 'Maria da Silva', membroId: 'm1' }));
    expect(res.status).toBe(201);
    expect(db.membro.findFirst).toHaveBeenCalledWith({ where: { id: 'm1', organizacaoId: 'org-a' }, select: { id: true } });
    expect(db.documentoEmitido.create.mock.calls[0][0].data.membroId).toBe('m1');
    db.membro.findFirst.mockResolvedValue(null);
    const outra = await POST(req('POST', { eventoFinanceiroId: 'l1', contribuinteNome: 'Maria', membroId: 'm-outra' }));
    expect(outra.status).toBe(400);
    expect((await outra.json()).error).toMatch(/Membro não encontrado/);
  });

  it('busca: só membros da igreja do lançamento, só id e nome, até 10', async () => {
    db.membro.findMany.mockResolvedValue([{ id: 'm1', nome: 'Maria da Silva' }]);
    const { GET } = await import('@/app/api/financeiro/recibos/membros/route');
    const res = await GET(busca('eventoFinanceiroId=l1&busca=mar'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([{ id: 'm1', nome: 'Maria da Silva' }]);
    expect(db.membro.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ organizacaoId: 'org-a', nome: { contains: 'mar', mode: 'insensitive' } }),
      select: { id: true, nome: true },
      take: 10,
    }));
  });

  it('busca: menos de 2 letras → lista vazia sem consultar; sem lançamento → 400; outra igreja → 403; sem permissão → 403', async () => {
    const { GET } = await import('@/app/api/financeiro/recibos/membros/route');
    expect(await (await GET(busca('eventoFinanceiroId=l1&busca=m'))).json()).toEqual([]);
    expect(db.membro.findMany).not.toHaveBeenCalled();
    expect((await GET(busca('busca=maria'))).status).toBe(400);
    db.eventoFinanceiro.findUnique.mockResolvedValue(dizimo({ organizacaoId: 'org-outra' }));
    expect((await GET(busca('eventoFinanceiroId=l1&busca=maria'))).status).toBe(403);
    (hasPermission as jest.Mock).mockResolvedValue(false);
    expect((await GET(busca('eventoFinanceiroId=l1&busca=maria'))).status).toBe(403);
  });
});

describe('PATCH /api/financeiro/recibos/[id]/cancelar', () => {
  const ctx = { params: Promise.resolve({ id: 'rec-1' }) };
  const recibo = { id: 'rec-1', organizacaoId: 'org-a', numero: 1, ano: 2026, status: 'EMITIDO', valor: new Prisma.Decimal('10') };

  it('exige motivo (400)', async () => {
    db.documentoEmitido.findUnique.mockResolvedValue(recibo);
    const { PATCH } = await import('@/app/api/financeiro/recibos/[id]/cancelar/route');
    expect((await PATCH(req('PATCH', {}), ctx)).status).toBe(400);
    expect(db.documentoEmitido.updateMany).not.toHaveBeenCalled();
  });

  it('cancela mantendo o número (nada é apagado nem renumerado)', async () => {
    db.documentoEmitido.findUnique
      .mockResolvedValueOnce(recibo)
      .mockResolvedValueOnce({ ...recibo, status: 'CANCELADO', motivoCancelamento: 'Valor digitado errado' });
    const { PATCH } = await import('@/app/api/financeiro/recibos/[id]/cancelar/route');
    const res = await PATCH(req('PATCH', { motivo: 'Valor digitado errado' }), ctx);
    expect(res.status).toBe(200);
    expect(db.documentoEmitido.updateMany.mock.calls[0][0]).toMatchObject({
      where: { id: 'rec-1', status: 'EMITIDO' },
      data: { status: 'CANCELADO', motivoCancelamento: 'Valor digitado errado' },
    });
    expect((await res.json()).numero).toBe(1);
    expect(db.sequenciaDocumento.upsert).not.toHaveBeenCalled();
  });

  it('recibo já cancelado → 400', async () => {
    db.documentoEmitido.findUnique.mockResolvedValue({ ...recibo, status: 'CANCELADO' });
    const { PATCH } = await import('@/app/api/financeiro/recibos/[id]/cancelar/route');
    expect((await PATCH(req('PATCH', { motivo: 'Duplicado' }), ctx)).status).toBe(400);
  });
});
