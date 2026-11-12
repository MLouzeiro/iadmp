/**
 * @jest-environment node
 */
import { getEscopo, filtroEscopo, garantirPertence, organizacaoIdParaCriar } from '@/lib/escopo';

jest.mock('@/lib/auth-helpers', () => ({
  requireAuth: jest.fn(),
}));

jest.mock('@/lib/audit', () => ({
  writeAudit: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('@/lib/prisma', () => ({
  prisma: {
    usuarioOrganizacao: {
      findMany: jest.fn(),
    },
    organizacao: {
      findFirst: jest.fn(),
    },
  },
}));

import { requireAuth } from '@/lib/auth-helpers';
import { writeAudit } from '@/lib/audit';
import { prisma } from '@/lib/prisma';

const mockRequireAuth = requireAuth as jest.Mock;
const mockWriteAudit = writeAudit as jest.Mock;
const mockVinculos = prisma.usuarioOrganizacao.findMany as jest.Mock;
const mockOrgFindFirst = prisma.organizacao.findFirst as jest.Mock;

function req(url: string): Request {
  return new Request(url);
}

beforeEach(() => {
  jest.clearAllMocks();
  mockWriteAudit.mockResolvedValue(undefined);
});

describe('getEscopo — não-master', () => {
  it('com um vínculo usa SEMPRE a organização da sessão, ignorando query de outra org', async () => {
    mockRequireAuth.mockResolvedValue({ id: 'u1', role: 'SECRETARIA', email: 'a@a.com', name: 'A' });
    mockVinculos.mockResolvedValue([
      { organizacao: { id: 'org-a', nome: 'Congregação A' } },
    ]);

    const escopo = await getEscopo(req('http://localhost/api/avisos?organizacaoId=org-b'));

    expect(escopo.modo).toBe('SINGLE');
    expect(escopo.organizacaoId).toBe('org-a');
    expect(escopo.isMaster).toBe(false);
    expect(mockVinculos).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'u1', ativo: true, organizacao: { ativo: true } } })
    );
  });

  it('não-master que solicita organização fora dos vínculos recebe 403 com auditoria', async () => {
    mockRequireAuth.mockResolvedValue({ id: 'u1', role: 'SECRETARIA' });
    mockVinculos.mockResolvedValue([
      { organizacao: { id: 'org-a', nome: 'A' } },
    ]);

    await expect(
      getEscopo(req('http://localhost/api/avisos'), 'org-b')
    ).rejects.toThrow('FORBIDDEN');
    expect(mockWriteAudit).toHaveBeenCalledWith(
      expect.objectContaining({ acao: 'ACESSO_NEGADO', organizacaoId: 'org-b', userId: 'u1' })
    );
  });

  it('não-master multi-vínculo sem pedido usa o primeiro vínculo', async () => {
    mockRequireAuth.mockResolvedValue({ id: 'u2', role: 'ADMIN_IGREJA' });
    mockVinculos.mockResolvedValue([
      { organizacao: { id: 'org-a', nome: 'A' } },
      { organizacao: { id: 'org-b', nome: 'B' } },
    ]);

    const escopo = await getEscopo(req('http://localhost/api/membros'));
    expect(escopo.organizacaoId).toBe('org-a');
  });

  it('não-master multi-vínculo com pedido dentro dos vínculos usa o pedido', async () => {
    mockRequireAuth.mockResolvedValue({ id: 'u2', role: 'ADMIN_IGREJA' });
    mockVinculos.mockResolvedValue([
      { organizacao: { id: 'org-a', nome: 'A' } },
      { organizacao: { id: 'org-b', nome: 'B' } },
    ]);

    const escopo = await getEscopo(null, 'org-b');
    expect(escopo.organizacaoId).toBe('org-b');
  });

  it('usuário sem vínculo ativo recebe 403', async () => {
    mockRequireAuth.mockResolvedValue({ id: 'u3', role: 'MEMBER' });
    mockVinculos.mockResolvedValue([]);

    await expect(getEscopo(null)).rejects.toThrow('FORBIDDEN');
  });
});

describe('getEscopo — master (SUPER_ADMIN)', () => {
  it('sem pedido enxerga todas (modo ALL, organizacaoId null)', async () => {
    mockRequireAuth.mockResolvedValue({ id: 'm1', role: 'SUPER_ADMIN' });
    mockVinculos.mockResolvedValue([]);

    const escopo = await getEscopo(req('http://localhost/api/membros'));
    expect(escopo.isMaster).toBe(true);
    expect(escopo.modo).toBe('ALL');
    expect(escopo.organizacaoId).toBeNull();
  });

  it('com pedido válido filtra a organização', async () => {
    mockRequireAuth.mockResolvedValue({ id: 'm1', role: 'SUPER_ADMIN' });
    mockVinculos.mockResolvedValue([]);
    mockOrgFindFirst.mockResolvedValue({ id: 'org-b', nome: 'B' });

    const escopo = await getEscopo(req('http://localhost/api/membros?organizacaoId=org-b'));
    expect(escopo.modo).toBe('SINGLE');
    expect(escopo.organizacaoId).toBe('org-b');
    expect(mockOrgFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'org-b', ativo: true } })
    );
  });

  it('master com pedido de organização inexistente/inativa recebe 403', async () => {
    mockRequireAuth.mockResolvedValue({ id: 'm1', role: 'SUPER_ADMIN' });
    mockVinculos.mockResolvedValue([]);
    mockOrgFindFirst.mockResolvedValue(null);

    await expect(getEscopo(null, 'org-fantasma')).rejects.toThrow('FORBIDDEN');
  });
});

describe('filtroEscopo', () => {
  it('modo ALL gera filtro vazio', () => {
    expect(
      filtroEscopo({
        user: { id: 'm1', role: 'SUPER_ADMIN' },
        isMaster: true,
        modo: 'ALL',
        organizacaoId: null,
        organizacoes: [],
      })
    ).toEqual({});
  });

  it('modo SINGLE filtra pela organização', () => {
    expect(
      filtroEscopo({
        user: { id: 'u1', role: 'SECRETARIA' },
        isMaster: false,
        modo: 'SINGLE',
        organizacaoId: 'org-a',
        organizacoes: [{ id: 'org-a', nome: 'A' }],
      })
    ).toEqual({ organizacaoId: 'org-a' });
  });
});

describe('organizacaoIdParaCriar', () => {
  it('não-master grava sempre na org do escopo, ignorando o body', () => {
    const id = organizacaoIdParaCriar(
      {
        user: { id: 'u1', role: 'SECRETARIA' },
        isMaster: false,
        modo: 'SINGLE',
        organizacaoId: 'org-a',
        organizacoes: [],
      },
      'org-b'
    );
    expect(id).toBe('org-a');
  });

  it('master pode escolher a org de gravação', () => {
    const id = organizacaoIdParaCriar(
      {
        user: { id: 'm1', role: 'SUPER_ADMIN' },
        isMaster: true,
        modo: 'ALL',
        organizacaoId: null,
        organizacoes: [],
      },
      'org-b'
    );
    expect(id).toBe('org-b');
  });

  it('master sem org definida precisa informar a organização', () => {
    expect(() =>
      organizacaoIdParaCriar({
        user: { id: 'm1', role: 'SUPER_ADMIN' },
        isMaster: true,
        modo: 'ALL',
        organizacaoId: null,
        organizacoes: [],
      })
    ).toThrow('ORG_REQUIRED');
  });
});

describe('garantirPertence', () => {
  const escopoA = {
    user: { id: 'u1', role: 'SECRETARIA' },
    isMaster: false,
    modo: 'SINGLE' as const,
    organizacaoId: 'org-a',
    organizacoes: [],
  };

  it('registro de outra organização lança FORBIDDEN com auditoria', async () => {
    await expect(
      garantirPertence(escopoA, { organizacaoId: 'org-b' }, { entidade: 'Aviso', entidadeId: 'av-1' })
    ).rejects.toThrow('FORBIDDEN');
    expect(mockWriteAudit).toHaveBeenCalledWith(
      expect.objectContaining({ acao: 'ACESSO_NEGADO', entidade: 'Aviso', organizacaoId: 'org-b' })
    );
  });

  it('registro da própria organização passa', async () => {
    await expect(
      garantirPertence(escopoA, { organizacaoId: 'org-a' })
    ).resolves.toBeUndefined();
  });

  it('registro inexistente (null) não bloqueia a resposta 404 da rota', async () => {
    await expect(garantirPertence(escopoA, null)).resolves.toBeUndefined();
  });

  it('master bypassa a checagem', async () => {
    await expect(
      garantirPertence(
        { user: { id: 'm1', role: 'SUPER_ADMIN' }, isMaster: true, modo: 'ALL', organizacaoId: null, organizacoes: [] },
        { organizacaoId: 'org-z' }
      )
    ).resolves.toBeUndefined();
    expect(mockWriteAudit).not.toHaveBeenCalled();
  });
});
