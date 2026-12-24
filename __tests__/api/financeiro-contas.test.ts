/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET as contasGET, POST as contasPOST } from '@/app/api/financeiro/contas/route';
import { PATCH as contaPATCH } from '@/app/api/financeiro/contas/[id]/route';
import { POST as padraoPOST } from '@/app/api/financeiro/contas/padrao/route';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';
import { getEscopo } from '@/lib/escopo';
import { PLANO_CONTAS_PADRAO, validarHierarquia } from '@/lib/plano-contas';

const g = () => globalThis as unknown as Record<string, jest.Mock>;
Object.assign(globalThis, {
  __cFindMany: jest.fn(),
  __cFindFirst: jest.fn(),
  __cFindUnique: jest.fn(),
  __cCreate: jest.fn(),
  __cUpdate: jest.fn(),
  __cCount: jest.fn(),
});

jest.mock('@/lib/prisma', () => {
  const conta = {
    findMany: (...a: unknown[]) => g().__cFindMany(...a),
    findFirst: (...a: unknown[]) => g().__cFindFirst(...a),
    findUnique: (...a: unknown[]) => g().__cFindUnique(...a),
    create: (...a: unknown[]) => g().__cCreate(...a),
    update: (...a: unknown[]) => g().__cUpdate(...a),
    count: (...a: unknown[]) => g().__cCount(...a),
  };
  return { prisma: { contaContabil: conta, $transaction: (fn: (tx: unknown) => unknown) => fn({ contaContabil: conta }) } };
});
jest.mock('@/lib/auth-helpers', () => ({ requireAuth: jest.fn(), hasPermission: jest.fn() }));
jest.mock('@/lib/audit', () => ({ writeAudit: jest.fn().mockResolvedValue(undefined) }));
jest.mock('@/lib/escopo', () => ({ ...jest.requireActual('@/lib/escopo'), getEscopo: jest.fn() }));

const mockAuth = requireAuth as jest.Mock;
const mockPerm = hasPermission as jest.Mock;
const escopo = { user: { id: 'u1', role: 'PASTOR' }, isMaster: false, modo: 'SINGLE', congregacaoId: 'c1', organizacaoId: 'org1', congregacoes: [] };
const URL_C = 'http://localhost/api/financeiro/contas';

function req(url: string, method = 'GET', body?: unknown) {
  return new NextRequest(url, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
}
const params = (id = 'k1') => ({ params: Promise.resolve({ id }) });
const agora = new Date('2026-01-01T00:00:00Z');

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.mockResolvedValue(escopo.user);
  mockPerm.mockResolvedValue(true);
  (getEscopo as jest.Mock).mockResolvedValue(escopo);
  g().__cFindMany.mockResolvedValue([]);
  g().__cFindFirst.mockResolvedValue(null);
  g().__cCreate.mockImplementation(async (a: { data: Record<string, unknown> }) => ({ id: `id-${a.data.codigo}`, ...a.data }));
  g().__cUpdate.mockImplementation(async (a: { data: Record<string, unknown> }) => ({ id: 'k1', ...a.data }));
  g().__cCount.mockResolvedValue(0);
});

describe('validarHierarquia', () => {
  it('exige mesmo tipo e código prefixado pelo pai', () => {
    expect(validarHierarquia({ codigo: '3.1', tipo: 'RECEITA' }, { codigo: '3', tipo: 'RECEITA' })).toBeNull();
    expect(validarHierarquia({ codigo: '4.1', tipo: 'RECEITA' }, { codigo: '3', tipo: 'RECEITA' })).toMatch(/começar com 3\./);
    expect(validarHierarquia({ codigo: '3.1', tipo: 'DESPESA' }, { codigo: '3', tipo: 'RECEITA' })).toMatch(/mesmo tipo/);
  });
});

describe('GET /api/financeiro/contas', () => {
  it('retorna 401 sem sessão', async () => {
    mockAuth.mockRejectedValue(new Error('UNAUTHORIZED'));
    expect((await contasGET(req(URL_C))).status).toBe(401);
  });

  it('retorna 403 sem financeiro:visualizar', async () => {
    mockPerm.mockResolvedValue(false);
    expect((await contasGET(req(URL_C))).status).toBe(403);
  });

  it('lista as contas da organização do usuário (200)', async () => {
    g().__cFindMany.mockResolvedValue([{ id: 'k1', codigo: '3', _count: { categorias: 2 }, createdAt: agora, updatedAt: agora }]);
    const res = await contasGET(req(`${URL_C}?organizacaoId=outra`));
    expect(res.status).toBe(200);
    expect(g().__cFindMany.mock.calls[0][0].where).toEqual({ organizacaoId: 'org1' });
    expect((await res.json())[0].totalCategorias).toBe(2);
  });

  it('SUPER_ADMIN sem organização selecionada recebe 400', async () => {
    (getEscopo as jest.Mock).mockResolvedValue({ ...escopo, isMaster: true, modo: 'ALL', organizacaoId: null, congregacaoId: null });
    expect((await contasGET(req(URL_C))).status).toBe(400);
  });
});

describe('POST /api/financeiro/contas', () => {
  it('retorna 403 sem financeiro:aprovar', async () => {
    mockPerm.mockImplementation(async (_u: string, _m: string, acao: string) => acao !== 'aprovar');
    expect((await contasPOST(req(URL_C, 'POST', { codigo: '3.6', nome: 'X', tipo: 'RECEITA' }))).status).toBe(403);
  });

  it('retorna 400 com código em formato inválido', async () => {
    const res = await contasPOST(req(URL_C, 'POST', { codigo: 'abc', nome: 'X', tipo: 'RECEITA' }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/Código/);
  });

  it('retorna 400 com código duplicado na organização', async () => {
    g().__cFindFirst.mockResolvedValueOnce({ id: 'existe' });
    const res = await contasPOST(req(URL_C, 'POST', { codigo: '3.1', nome: 'Dízimos', tipo: 'RECEITA' }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/Já existe/);
  });

  it('cria conta filha válida (201)', async () => {
    g().__cFindFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'p3', codigo: '3', tipo: 'RECEITA' });
    const res = await contasPOST(req(URL_C, 'POST', { codigo: '3.6', nome: 'Aluguel do salão', tipo: 'RECEITA', paiId: 'p3' }));
    expect(res.status).toBe(201);
    expect(g().__cCreate).toHaveBeenCalledWith({ data: { organizacaoId: 'org1', codigo: '3.6', nome: 'Aluguel do salão', tipo: 'RECEITA', paiId: 'p3' } });
  });
});

describe('PATCH /api/financeiro/contas/[id]', () => {
  const existente = { id: 'k1', organizacaoId: 'org1', codigo: '4.9', nome: 'Outras', tipo: 'DESPESA', paiId: null, ativo: true };

  it('inativa a conta em vez de excluir (200)', async () => {
    g().__cFindUnique.mockResolvedValue(existente);
    const res = await contaPATCH(req(`${URL_C}/k1`, 'PATCH', { ativo: false }), params());
    expect(res.status).toBe(200);
    expect(g().__cUpdate).toHaveBeenCalledWith({ where: { id: 'k1' }, data: { ativo: false } });
  });

  it('retorna 403 para conta de outra organização', async () => {
    g().__cFindUnique.mockResolvedValue({ ...existente, organizacaoId: 'org2' });
    expect((await contaPATCH(req(`${URL_C}/k1`, 'PATCH', { nome: 'X' }), params())).status).toBe(403);
  });

  it('retorna 404 quando não existe', async () => {
    g().__cFindUnique.mockResolvedValue(null);
    expect((await contaPATCH(req(`${URL_C}/k1`, 'PATCH', { nome: 'X' }), params())).status).toBe(404);
  });

  it('impede a conta de ser pai dela mesma', async () => {
    g().__cFindUnique.mockResolvedValue(existente);
    expect((await contaPATCH(req(`${URL_C}/k1`, 'PATCH', { paiId: 'k1' }), params())).status).toBe(400);
  });
});

describe('POST /api/financeiro/contas/padrao', () => {
  it('cria o plano padrão com hierarquia quando a organização não tem contas (201)', async () => {
    const res = await padraoPOST(req(`${URL_C}/padrao`, 'POST', {}));
    expect(res.status).toBe(201);
    expect((await res.json()).criadas).toBe(PLANO_CONTAS_PADRAO.length);
    const filha = g().__cCreate.mock.calls.find((c: [{ data: { codigo: string } }]) => c[0].data.codigo === '3.1')[0].data;
    expect(filha.paiId).toBe('id-3');
  });

  it('retorna 400 se já houver plano de contas', async () => {
    g().__cCount.mockResolvedValue(5);
    expect((await padraoPOST(req(`${URL_C}/padrao`, 'POST', {}))).status).toBe(400);
    expect(g().__cCreate).not.toHaveBeenCalled();
  });
});
