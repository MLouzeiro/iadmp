/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET as saudeGET } from '@/app/api/financeiro/saude/route';
import { GET as configGET, PATCH as configPATCH } from '@/app/api/financeiro/configuracao/route';
import { GET as orcGET, POST as orcPOST } from '@/app/api/financeiro/orcamentos/route';
import { DELETE as orcDELETE } from '@/app/api/financeiro/orcamentos/[id]/route';
import { GET as despGET, POST as despPOST } from '@/app/api/financeiro/despesas-pendentes/route';
import { PATCH as despPATCH, DELETE as despDELETE } from '@/app/api/financeiro/despesas-pendentes/[id]/route';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { getEscopo, garantirPertence } from '@/lib/escopo';

const efFindMany = jest.fn();
const efAggregate = jest.fn();
const configFindUnique = jest.fn();
const configFindMany = jest.fn();
const configUpsert = jest.fn();
const orcFindMany = jest.fn();
const orcFindUnique = jest.fn();
const orcUpsert = jest.fn();
const orcDelete = jest.fn();
const despFindMany = jest.fn();
const despFindUnique = jest.fn();
const despCreate = jest.fn();
const despUpdate = jest.fn();
const congFindMany = jest.fn();
const congFindFirst = jest.fn();
const catFindFirst = jest.fn();
const fechFindMany = jest.fn();
const userFindMany = jest.fn();

Object.assign(globalThis as unknown as Record<string, jest.Mock>, {
  __efFindMany: efFindMany,
  __efAggregate: efAggregate,
  __configFindUnique: configFindUnique,
  __configFindMany: configFindMany,
  __configUpsert: configUpsert,
  __orcFindMany: orcFindMany,
  __orcFindUnique: orcFindUnique,
  __orcUpsert: orcUpsert,
  __orcDelete: orcDelete,
  __despFindMany: despFindMany,
  __despFindUnique: despFindUnique,
  __despCreate: despCreate,
  __despUpdate: despUpdate,
  __congFindMany: congFindMany,
  __congFindFirst: congFindFirst,
  __catFindFirst: catFindFirst,
  __fechFindMany: fechFindMany,
  __userFindMany: userFindMany,
});

const g = () => globalThis as unknown as Record<string, jest.Mock>;

jest.mock('@/lib/prisma', () => ({
  prisma: {
    eventoFinanceiro: {
      findMany: (...a: unknown[]) => g().__efFindMany(...a),
      aggregate: (...a: unknown[]) => g().__efAggregate(...a),
    },
    configuracaoFinanceira: {
      findUnique: (...a: unknown[]) => g().__configFindUnique(...a),
      findMany: (...a: unknown[]) => g().__configFindMany(...a),
      upsert: (...a: unknown[]) => g().__configUpsert(...a),
    },
    orcamentoCategoria: {
      findMany: (...a: unknown[]) => g().__orcFindMany(...a),
      findUnique: (...a: unknown[]) => g().__orcFindUnique(...a),
      upsert: (...a: unknown[]) => g().__orcUpsert(...a),
      delete: (...a: unknown[]) => g().__orcDelete(...a),
    },
    despesaPendente: {
      findMany: (...a: unknown[]) => g().__despFindMany(...a),
      findUnique: (...a: unknown[]) => g().__despFindUnique(...a),
      create: (...a: unknown[]) => g().__despCreate(...a),
      update: (...a: unknown[]) => g().__despUpdate(...a),
    },
    congregacao: {
      findMany: (...a: unknown[]) => g().__congFindMany(...a),
      findFirst: (...a: unknown[]) => g().__congFindFirst(...a),
    },
    categoriaFinanceira: {
      findFirst: (...a: unknown[]) => g().__catFindFirst(...a),
    },
    fechamentoMensal: {
      findMany: (...a: unknown[]) => g().__fechFindMany(...a),
      findUnique: jest.fn(),
    },
    user: {
      findMany: (...a: unknown[]) => g().__userFindMany(...a),
    },
  },
}));

jest.mock('@/lib/auth-helpers', () => ({
  requireAuth: jest.fn(),
  hasPermission: jest.fn(),
}));

jest.mock('@/lib/audit', () => ({
  writeAudit: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('@/lib/escopo', () => ({
  getEscopo: jest.fn(),
  filtroEscopo: jest.fn(() => ({ organizacaoId: 'org1', congregacaoId: 'cg1' })),
  organizacaoIdParaCriar: jest.fn(() => 'org1'),
  congregacaoIdParaCriar: jest.fn(() => 'cg1'),
  garantirPertence: jest.fn().mockResolvedValue(undefined),
}));

const mockAuth = requireAuth as jest.Mock;
const mockPerm = hasPermission as jest.Mock;
const mockEscopo = getEscopo as jest.Mock;
const mockPertence = garantirPertence as jest.Mock;

const ESCOPO = {
  user: { id: 'u1', role: 'ADMIN_IGREJA', congregacao: { id: 'cg1' } },
  isMaster: false,
  modo: 'SINGLE',
  congregacaoId: 'cg1',
  organizacaoId: 'org1',
  congregacoes: [{ id: 'cg1', nome: 'Sede', organizacaoId: 'org1' }],
};

function jsonRequest(url: string, method: string, body?: unknown): NextRequest {
  return new NextRequest(url, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
}

const params = (id = 'id1') => ({ params: Promise.resolve({ id }) });

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.mockResolvedValue({ id: 'u1', role: 'ADMIN_IGREJA' });
  mockPerm.mockResolvedValue(true);
  mockEscopo.mockResolvedValue(ESCOPO);
  mockPertence.mockResolvedValue(undefined);
  efFindMany.mockResolvedValue([]);
  fechFindMany.mockResolvedValue([]);
  userFindMany.mockResolvedValue([]);
  efAggregate.mockResolvedValue({ _sum: { valor: null } });
  configFindUnique.mockResolvedValue(null);
  configFindMany.mockResolvedValue([]);
  configUpsert.mockResolvedValue({
    id: 'cfg1',
    organizacaoId: 'org1',
    fundoReservaMetaMeses: 8,
    fundoReservaAtual: 5000,
    despesaFixaMensal: 3000,
    mesesHistorico: 6,
    updatedAt: new Date('2026-11-18T00:00:00Z'),
  });
  orcFindMany.mockResolvedValue([]);
  orcFindUnique.mockResolvedValue(null);
  orcUpsert.mockResolvedValue({
    id: 'orc1',
    organizacaoId: 'org1',
    congregacaoId: 'cg1',
    categoriaFinanceiraId: 'cat1',
    anoMes: '2026-11',
    valorPrevisto: 1000,
  });
  orcDelete.mockResolvedValue({});
  despFindMany.mockResolvedValue([]);
  despFindUnique.mockResolvedValue(null);
  despCreate.mockResolvedValue({
    id: 'd1',
    organizacaoId: 'org1',
    congregacaoId: 'cg1',
    descricao: 'Conta de luz',
    valor: 450.5,
    vencimento: new Date('2026-12-10T00:00:00Z'),
    status: 'PENDENTE',
    categoriaFinanceiraId: null,
    fornecedor: null,
    observacoes: null,
    dataPagamento: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  despUpdate.mockResolvedValue({
    id: 'd1',
    organizacaoId: 'org1',
    congregacaoId: 'cg1',
    descricao: 'Conta de luz',
    valor: 450.5,
    vencimento: new Date('2026-12-10T00:00:00Z'),
    status: 'PAGA',
    categoriaFinanceiraId: null,
    fornecedor: null,
    observacoes: null,
    dataPagamento: new Date('2026-11-18T00:00:00Z'),
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  congFindMany.mockResolvedValue([{ id: 'cg1', nome: 'Sede' }]);
  congFindFirst.mockResolvedValue({ id: 'cg1' });
  catFindFirst.mockResolvedValue({ id: 'cat1' });
});

describe('GET /api/financeiro/saude', () => {
  it('retorna 401 sem sessão', async () => {
    mockAuth.mockRejectedValue(new Error('UNAUTHORIZED'));
    const res = await saudeGET(jsonRequest('http://localhost/api/financeiro/saude', 'GET'));
    expect(res.status).toBe(401);
  });

  it('retorna 403 sem permissão', async () => {
    mockPerm.mockResolvedValue(false);
    const res = await saudeGET(jsonRequest('http://localhost/api/financeiro/saude', 'GET'));
    expect(res.status).toBe(403);
  });

  it('retorna score, período e orçamento para a congregação', async () => {
    const res = await saudeGET(jsonRequest('http://localhost/api/financeiro/saude', 'GET'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.periodo.mes).toMatch(/^\d{4}-\d{2}$/);
    expect(body.saude.score.total).toBeGreaterThanOrEqual(0);
    expect(body.saude.score.nivel).toBeDefined();
    expect(body.orcamento.itens).toEqual([]);
    expect(body.origemDados).toContain('EventoFinanceiro');
    expect(body.fechamento).toEqual({ ultimoFechado: null, pendentes: [] });
  });

  describe('fechamento mensal', () => {
    beforeEach(() => {
      jest.useFakeTimers({ now: new Date('2026-12-15T15:00:00Z'), doNotFake: ['nextTick', 'setImmediate', 'setTimeout', 'setInterval', 'queueMicrotask'] });
    });
    afterEach(() => jest.useRealTimers());

    it('traz o último mês fechado e os meses anteriores sem fechamento (com movimento ou reabertos)', async () => {
      efFindMany.mockResolvedValue([
        { valor: 100, generoMovimentacao: 'ENTRADA', quando: new Date('2026-11-10T15:00:00Z'), eventoId: null, congregacaoId: 'cg1', categoriaFinanceiraId: null },
        { valor: 50, generoMovimentacao: 'SAIDA', quando: new Date('2026-12-05T15:00:00Z'), eventoId: null, congregacaoId: 'cg1', categoriaFinanceiraId: null },
      ]);
      fechFindMany.mockResolvedValue([
        { anoMes: '2026-09', status: 'ABERTO', saldoInicial: 0, saldoFinal: 0, fechadoEm: new Date('2026-10-02T12:00:00Z'), fechadoPorId: 'u1', reabertoEm: new Date('2026-10-20T13:00:00Z'), reabertoPorId: 'u2', motivoReabertura: 'Oferta esquecida' },
        { anoMes: '2026-10', status: 'FECHADO', saldoInicial: 0, saldoFinal: 0, fechadoEm: new Date('2026-11-03T18:30:00Z'), fechadoPorId: 'u1' },
      ]);
      userFindMany.mockResolvedValue([{ id: 'u1', name: 'Ana Tesoureira' }, { id: 'u2', name: 'Pr. Carlos' }]);

      const body = await (await saudeGET(jsonRequest('http://localhost/api/financeiro/saude', 'GET'))).json();
      expect(fechFindMany).toHaveBeenCalledWith({ where: { organizacaoId: 'org1', anoMes: { gte: '2026-01', lte: '2026-11' } } });
      expect(userFindMany).toHaveBeenCalledWith(expect.objectContaining({ select: { id: true, name: true } }));
      expect(body.fechamento).toEqual({
        ultimoFechado: { anoMes: '2026-10', fechadoEm: '2026-11-03T18:30:00.000Z', fechadoPor: 'Ana Tesoureira' },
        pendentes: [
          { anoMes: '2026-09', reaberto: true, reabertoEm: '2026-10-20T13:00:00.000Z', reabertoPor: 'Pr. Carlos', motivoReabertura: 'Oferta esquecida' },
          { anoMes: '2026-11', reaberto: false, reabertoEm: null, reabertoPor: null, motivoReabertura: null },
        ],
      });
    });

    it('sem igreja selecionada (todas): não consulta o fechamento', async () => {
      mockEscopo.mockResolvedValue({ ...ESCOPO, isMaster: true, modo: 'ALL', congregacaoId: null, organizacaoId: null });
      congFindMany.mockResolvedValue([]);
      const body = await (await saudeGET(jsonRequest('http://localhost/api/financeiro/saude', 'GET'))).json();
      expect(body.fechamento).toBeNull();
      expect(fechFindMany).not.toHaveBeenCalled();
    });
  });
});

describe('/api/financeiro/configuracao', () => {
  it('GET devolve os padrões quando não há configuração', async () => {
    const res = await configGET(jsonRequest('http://localhost/api/financeiro/configuracao', 'GET'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.fundoReservaMetaMeses).toBe(6);
    expect(body.fundoReservaAtual).toBe(0);
  });

  it('PATCH exige permissão de edição', async () => {
    mockPerm.mockResolvedValue(false);
    const res = await configPATCH(jsonRequest('http://localhost/api/financeiro/configuracao', 'PATCH', { fundoReservaMetaMeses: 8 }));
    expect(res.status).toBe(403);
  });

  it('PATCH faz upsert da configuração', async () => {
    const res = await configPATCH(
      jsonRequest('http://localhost/api/financeiro/configuracao', 'PATCH', { fundoReservaMetaMeses: 8, fundoReservaAtual: 5000 })
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.fundoReservaMetaMeses).toBe(8);
    expect(configUpsert).toHaveBeenCalledWith(
      expect.objectContaining({ where: { organizacaoId: 'org1' } })
    );
  });
});

describe('/api/financeiro/orcamentos', () => {
  it('GET retorna orçamentos e realizado', async () => {
    orcFindMany.mockResolvedValue([
      {
        id: 'orc1',
        organizacaoId: 'org1',
        congregacaoId: 'cg1',
        congregacao: { id: 'cg1', nome: 'Sede' },
        categoriaFinanceiraId: 'cat1',
        categoriaFinanceira: { id: 'cat1', nome: 'Energia', genero: 'SAIDA' },
        anoMes: '2026-11',
        valorPrevisto: 1000,
      },
    ]);
    efFindMany.mockResolvedValue([{ valor: 1200, categoriaFinanceiraId: 'cat1', congregacaoId: 'cg1' }]);
    const res = await orcGET(jsonRequest('http://localhost/api/financeiro/orcamentos?anoMes=2026-11', 'GET'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.itens[0].realizado).toBe(1200);
    expect(body.itens[0].excedido).toBe(true);
  });

  it('POST valida a categoria da organização e faz upsert', async () => {
    const res = await orcPOST(
      jsonRequest('http://localhost/api/financeiro/orcamentos', 'POST', {
        congregacaoId: 'cg1',
        categoriaFinanceiraId: 'cat1',
        anoMes: '2026-11',
        valorPrevisto: 1000,
      })
    );
    expect(res.status).toBe(201);
    expect(orcUpsert).toHaveBeenCalled();
  });

  it('POST rejeita categoria de outra organização', async () => {
    catFindFirst.mockResolvedValue(null);
    const res = await orcPOST(
      jsonRequest('http://localhost/api/financeiro/orcamentos', 'POST', {
        congregacaoId: 'cg1',
        categoriaFinanceiraId: 'cat-outra',
        anoMes: '2026-11',
        valorPrevisto: 1000,
      })
    );
    expect(res.status).toBe(400);
  });

  it('DELETE garante escopo antes de excluir', async () => {
    orcFindUnique.mockResolvedValue({ id: 'id1', organizacaoId: 'org2', congregacaoId: 'cg2' });
    mockPertence.mockRejectedValue(new Error('FORBIDDEN'));
    const res = await orcDELETE(jsonRequest('http://localhost/api/financeiro/orcamentos/id1', 'DELETE'), params());
    expect(res.status).toBe(403);
    expect(orcDelete).not.toHaveBeenCalled();
  });
});

describe('/api/financeiro/despesas-pendentes', () => {
  it('GET retorna 401 sem sessão', async () => {
    mockAuth.mockRejectedValue(new Error('UNAUTHORIZED'));
    const res = await despGET(jsonRequest('http://localhost/api/financeiro/despesas-pendentes', 'GET'));
    expect(res.status).toBe(401);
  });

  it('GET converte Decimal e data', async () => {
    despFindMany.mockResolvedValue([
      {
        id: 'd1',
        organizacaoId: 'org1',
        congregacaoId: 'cg1',
        descricao: 'Luz',
        valor: { toString: () => '450.50' },
        vencimento: new Date('2026-12-10T00:00:00Z'),
        status: 'PENDENTE',
        dataPagamento: null,
        categoriaFinanceira: null,
        congregacao: { id: 'cg1', nome: 'Sede' },
      },
    ]);
    const res = await despGET(jsonRequest('http://localhost/api/financeiro/despesas-pendentes', 'GET'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body[0].valor).toBe(450.5);
    expect(body[0].vencimento).toBe('2026-12-10T00:00:00.000Z');
  });

  it('POST cria despesa pendente', async () => {
    const res = await despPOST(
      jsonRequest('http://localhost/api/financeiro/despesas-pendentes', 'POST', {
        congregacaoId: 'cg1',
        descricao: 'Conta de luz',
        valor: 450.5,
        vencimento: '2026-12-10',
      })
    );
    expect(res.status).toBe(201);
    expect(despCreate).toHaveBeenCalled();
  });

  it('POST rejeita corpo inválido', async () => {
    const res = await despPOST(
      jsonRequest('http://localhost/api/financeiro/despesas-pendentes', 'POST', { descricao: '', valor: 0, vencimento: '' })
    );
    expect(res.status).toBe(400);
  });

  it('PATCH não marca como paga (Sprint 2: pagar exige a rota própria com comprovante)', async () => {
    despFindUnique.mockResolvedValue({
      id: 'id1',
      organizacaoId: 'org1',
      congregacaoId: 'cg1',
      status: 'PENDENTE',
      dataPagamento: null,
    });
    const res = await despPATCH(
      jsonRequest('http://localhost/api/financeiro/despesas-pendentes/id1', 'PATCH', { status: 'PAGA' }),
      params()
    );
    expect(res.status).toBe(400);
    expect(despUpdate).not.toHaveBeenCalled();
  });

  it('DELETE cancela em vez de apagar o registro', async () => {
    despFindUnique.mockResolvedValue({ id: 'id1', organizacaoId: 'org1', congregacaoId: 'cg1', status: 'PENDENTE' });
    despUpdate.mockResolvedValue({ id: 'id1', status: 'CANCELADA', dataPagamento: null });
    const res = await despDELETE(
      jsonRequest('http://localhost/api/financeiro/despesas-pendentes/id1', 'DELETE'),
      params()
    );
    expect(res.status).toBe(200);
    expect(despUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: 'CANCELADA' } })
    );
  });
});
