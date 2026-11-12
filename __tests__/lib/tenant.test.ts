/**
 * @jest-environment node
 */
import { resolveOrgScope, resolveTargetOrgId, assertOrgAccess, assertTargetUserScope, withOrgScope, orgFilter, resolvePublicOrganizacaoId, ORG_FORBIDDEN, ORG_REQUIRED } from '@/lib/tenant';
import { canManageOrganization } from '@/lib/auth-helpers';
import { prisma } from '@/lib/prisma';

jest.mock('@/lib/prisma', () => ({
  prisma: {
    user: {
      findUnique: jest.fn().mockResolvedValue(null),
    },
    usuarioOrganizacao: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
    },
    organizacao: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
    },
    auditLog: {
      create: jest.fn().mockResolvedValue({}),
    },
  },
}));

jest.mock('@/lib/auth-helpers', () => ({
  canManageOrganization: jest.fn(),
}));

const mockFindMany = prisma.usuarioOrganizacao.findMany as jest.Mock;
const mockAudit = prisma.auditLog.create as jest.Mock;
const mockCan = canManageOrganization as jest.Mock;
const mockOrgs = prisma.organizacao.findMany as jest.Mock;
const mockOrgFindFirst = prisma.organizacao.findFirst as jest.Mock;
const mockUserFindUnique = prisma.user.findUnique as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  mockFindMany.mockResolvedValue([{ organizacaoId: 'org-a' }, { organizacaoId: 'org-b' }]);
  mockCan.mockResolvedValue(true);
  mockUserFindUnique.mockImplementation(({ where }: { where: { id: string } }) => Promise.resolve(
    where.id === 'alvo'
      ? { congregacaoId: 'cong-a' }
      : { congregacaoId: 'cong-a', congregacao: { id: 'cong-a', organizacaoId: 'org-a', ativo: true, organizacao: { ativo: true } } }
  ));
});

describe('resolveOrgScope', () => {
  it('SUPER_ADMIN recebe modo ALL sem consultar vinculos', async () => {
    const scope = await resolveOrgScope({ id: 'u1', role: 'SUPER_ADMIN' });
    expect(scope).toEqual({ mode: 'ALL', orgIds: [], requestedOrgId: null });
    expect(mockFindMany).not.toHaveBeenCalled();
  });

  it('nao-SUPER_ADMIN recebe somente a congregacao vinculada', async () => {
    const scope = await resolveOrgScope({ id: 'u1', role: 'PASTOR' });
    expect(scope.mode).toBe('SINGLE');
    expect(scope.orgIds).toEqual(['org-a']);
    expect(scope.congregacaoId).toBe('cong-a');
  });

  it('o vínculo único continua em modo SINGLE', async () => {
    const scope = await resolveOrgScope({ id: 'u1', role: 'PASTOR' });
    expect(scope.mode).toBe('SINGLE');
    expect(scope.orgIds).toEqual(['org-a']);
  });

  it('ignora organizacao enviada pelo navegador e mantém a congregacao da sessao', async () => {
    const scope = await resolveOrgScope({ id: 'u1', role: 'PASTOR' }, 'org-outra');
    expect(scope.orgIds).toEqual(['org-a']);
    expect(scope.congregacaoId).toBe('cong-a');
  });

  it('organizacao enviada pelo navegador nao troca a congregacao ativa', async () => {
    const scope = await resolveOrgScope({ id: 'u1', role: 'PASTOR' }, 'org-b');
    expect(scope.mode).toBe('SINGLE');
    expect(scope.requestedOrgId).toBe('org-a');
  });

  it('sem nenhum vinculo lanca ORG_FORBIDDEN', async () => {
    mockUserFindUnique.mockResolvedValue(null);
    await expect(resolveOrgScope({ id: 'u1', role: 'MEMBER' })).rejects.toThrow(ORG_FORBIDDEN);
  });

  it('SUPER_ADMIN pode pedir qualquer organizacao', async () => {
    const scope = await resolveOrgScope({ id: 'u1', role: 'SUPER_ADMIN' }, 'org-qualquer');
    expect(scope.mode).toBe('ALL');
    expect(scope.requestedOrgId).toBe('org-qualquer');
    expect(mockFindMany).not.toHaveBeenCalled();
  });
});

describe('resolveTargetOrgId', () => {
  it('usa a organizacao pedida quando informada', async () => {
    mockFindMany.mockResolvedValue([{ organizacaoId: 'org-a' }]);
    const id = await resolveTargetOrgId({ id: 'u1', role: 'PASTOR' }, 'org-a');
    expect(id).toBe('org-a');
  });

  it('resolve automatico quando o usuario tem um unico vinculo', async () => {
    mockFindMany.mockResolvedValue([{ organizacaoId: 'org-a' }]);
    const id = await resolveTargetOrgId({ id: 'u1', role: 'PASTOR' });
    expect(id).toBe('org-a');
  });

  it('SUPER_ADMIN com uma unica organizacao ativa resolve automatico', async () => {
    mockOrgs.mockResolvedValue([{ id: 'org-unica' }]);
    const id = await resolveTargetOrgId({ id: 'u1', role: 'SUPER_ADMIN' });
    expect(id).toBe('org-unica');
  });

  it('SUPER_ADMIN com multiplas organizacoes ativas lanca ORG_REQUIRED', async () => {
    mockOrgs.mockResolvedValue([{ id: 'org-a' }, { id: 'org-b' }]);
    await expect(resolveTargetOrgId({ id: 'u1', role: 'SUPER_ADMIN' })).rejects.toThrow(ORG_REQUIRED);
  });

  it('usuario nao escolhe outra organizacao mesmo que tenha vinculo antigo', async () => {
    mockFindMany.mockResolvedValue([{ organizacaoId: 'org-a' }, { organizacaoId: 'org-b' }]);
    mockOrgs.mockResolvedValue([{ id: 'org-a' }, { id: 'org-b' }]);
    await expect(resolveTargetOrgId({ id: 'u1', role: 'LIDER' }, 'org-b')).resolves.toBe('org-a');
  });
});

describe('assertOrgAccess', () => {
  it('resolve quando o usuario tem vinculo', async () => {
    await expect(assertOrgAccess('u1', 'org-a')).resolves.toBeUndefined();
    expect(mockCan).toHaveBeenCalledWith('u1', 'org-a');
    expect(mockAudit).not.toHaveBeenCalled();
  });

  it('lanca ORG_FORBIDDEN e audita ACESSO_NEGADO quando negado', async () => {
    mockCan.mockResolvedValue(false);
    await expect(assertOrgAccess('u1', 'org-outra')).rejects.toThrow(ORG_FORBIDDEN);
    expect(mockAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 'u1',
          acao: 'ACESSO_NEGADO',
          entidade: 'Organizacao',
          entidadeId: 'org-outra',
          resultado: 'NEGADO',
        }),
      })
    );
  });
});

describe('assertTargetUserScope', () => {
  it('SUPER_ADMIN nao e restringido', async () => {
    await expect(assertTargetUserScope({ id: 'u1', role: 'SUPER_ADMIN' }, 'alvo')).resolves.toBeUndefined();
    expect(mockUserFindUnique).not.toHaveBeenCalled();
  });

  it('lanca NOT_FOUND quando o alvo nao existe', async () => {
    mockUserFindUnique.mockResolvedValue(null);
    await expect(assertTargetUserScope({ id: 'u1', role: 'LIDER' }, 'alvo')).rejects.toThrow('NOT_FOUND');
  });

  it('considera apenas vinculos ativos de organizacoes ativas', async () => {
    mockUserFindUnique.mockResolvedValueOnce({ congregacaoId: 'cong-a' }).mockResolvedValueOnce({ congregacaoId: 'cong-a' });
    mockFindMany.mockResolvedValue([{ organizacaoId: 'org-a' }]);

    await expect(assertTargetUserScope({ id: 'u1', role: 'LIDER' }, 'alvo')).resolves.toBeUndefined();

    expect(mockUserFindUnique).toHaveBeenCalledWith({ where: { id: 'alvo' }, select: { congregacaoId: true, organizacoes: { where: { ativo: true, organizacao: { ativo: true } }, select: { organizacaoId: true } } } });
  });

  it('lanca ORG_FORBIDDEN e audita quando nao ha organizacao em comum', async () => {
    mockUserFindUnique.mockResolvedValueOnce({ congregacaoId: 'cong-b' }).mockResolvedValueOnce({ congregacaoId: 'cong-a' });
    mockFindMany.mockResolvedValue([{ organizacaoId: 'org-a' }]);

    await expect(assertTargetUserScope({ id: 'u1', role: 'LIDER' }, 'alvo')).rejects.toThrow(ORG_FORBIDDEN);
    expect(mockAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 'u1',
          acao: 'ACESSO_NEGADO',
          entidade: 'User',
          entidadeId: 'alvo',
          resultado: 'NEGADO',
        }),
      })
    );
  });
});

describe('withOrgScope / orgFilter', () => {
  it('modo ALL nao injeta filtro', () => {
    expect(withOrgScope({ nome: 'x' }, { mode: 'ALL', orgIds: [] })).toEqual({ nome: 'x' });
    expect(orgFilter({ mode: 'ALL', orgIds: [] })).toEqual({});
  });

  it('modo MULTI injeta organizacaoId in orgIds', () => {
    const where = withOrgScope({ nome: 'x' }, { mode: 'MULTI', orgIds: ['a', 'b'] });
    expect(where).toEqual({ nome: 'x', organizacaoId: { in: ['a', 'b'] } });
  });

  it('nao sobrescreve organizacaoId ja explicito', () => {
    const where = withOrgScope(
      { organizacaoId: 'a' },
      { mode: 'MULTI', orgIds: ['a', 'b'] }
    );
    expect(where.organizacaoId).toBe('a');
  });
});

describe('resolvePublicOrganizacaoId', () => {
  it('slug valido e ativo com site publico retorna o id', async () => {
    mockOrgFindFirst.mockResolvedValue({ id: 'org-x' });
    const id = await resolvePublicOrganizacaoId({ slug: 'sede' });
    expect(id).toBe('org-x');
    expect(mockOrgFindFirst).toHaveBeenCalledWith({
      where: { slug: 'sede', ativo: true, sitePublico: true },
      select: { id: true },
    });
  });

  it('slug invalido retorna null SEM fallback para outra organizacao', async () => {
    mockOrgFindFirst.mockResolvedValue(null);
    const id = await resolvePublicOrganizacaoId({ slug: 'nao-existe' });
    expect(id).toBeNull();
    expect(mockOrgFindFirst).toHaveBeenCalledTimes(1);
  });

  it('organizacaoId invalido retorna null SEM fallback', async () => {
    mockOrgFindFirst.mockResolvedValue(null);
    const id = await resolvePublicOrganizacaoId({ organizacaoId: 'org-fantasma' });
    expect(id).toBeNull();
    expect(mockOrgFindFirst).toHaveBeenCalledTimes(1);
    expect(mockOrgFindFirst).toHaveBeenCalledWith({
      where: { id: 'org-fantasma', ativo: true, sitePublico: true },
      select: { id: true },
    });
  });

  it('sem parametros usa a primeira organizacao ativa (portal geral)', async () => {
    mockOrgFindFirst.mockResolvedValue({ id: 'org-padrao' });
    const id = await resolvePublicOrganizacaoId({});
    expect(id).toBe('org-padrao');
    expect(mockOrgFindFirst).toHaveBeenCalledWith({
      where: { ativo: true },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
    });
  });
});
