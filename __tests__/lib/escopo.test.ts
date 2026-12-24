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
    organizacao: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
    },
    congregacao: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
    },
  },
}));

import { requireAuth } from '@/lib/auth-helpers';
import { writeAudit } from '@/lib/audit';
import { prisma } from '@/lib/prisma';

const mockRequireAuth = requireAuth as jest.Mock;
const mockWriteAudit = writeAudit as jest.Mock;
const mockOrganizacaoFindFirst = prisma.organizacao.findFirst as jest.Mock;
const mockCongregacaoFindFirst = prisma.congregacao.findFirst as jest.Mock;
const mockCongregacaoFindMany = prisma.congregacao.findMany as jest.Mock;

function req(url: string): Request {
  return new Request(url);
}

beforeEach(() => {
  jest.clearAllMocks();
  mockWriteAudit.mockResolvedValue(undefined);
  mockOrganizacaoFindFirst.mockResolvedValue(null);
  mockCongregacaoFindMany.mockResolvedValue([]);
});

describe('getEscopo — não-master', () => {
  it('usa o vínculo de congregação da sessão e não aceita outra congregação', async () => {
    mockRequireAuth.mockResolvedValue({
      id: 'u1', role: 'SECRETARIA', email: 'a@a.com', name: 'A',
      congregacao: { id: 'cong-a', nome: 'Congregação A', organizacaoId: 'org-a' },
    });
    mockCongregacaoFindFirst.mockResolvedValue({ id: 'cong-a', nome: 'Congregação A', organizacaoId: 'org-a' });

    const escopo = await getEscopo(req('http://localhost/api/avisos'));
    expect(escopo.modo).toBe('SINGLE');
    expect(escopo.organizacaoId).toBe('org-a');
    expect(escopo.congregacaoId).toBe('cong-a');
    expect(escopo.isMaster).toBe(false);

    await expect(getEscopo(req('http://localhost/api/avisos?congregacaoId=cong-b'))).rejects.toThrow('FORBIDDEN');
  });

  it('não-master que solicita organização fora dos vínculos recebe 403 com auditoria', async () => {
    mockRequireAuth.mockResolvedValue({ id: 'u1', role: 'SECRETARIA', congregacao: { id: 'cong-a', nome: 'A', organizacaoId: 'org-a' } });
    mockCongregacaoFindFirst.mockResolvedValue({ id: 'cong-a', nome: 'A', organizacaoId: 'org-a' });

    await expect(
      getEscopo(req('http://localhost/api/avisos'), 'cong-b')
    ).rejects.toThrow('FORBIDDEN');
    expect(mockWriteAudit).toHaveBeenCalledWith(
      expect.objectContaining({ acao: 'ACESSO_NEGADO', entidadeId: 'cong-b', userId: 'u1' })
    );
  });

  it('usuário fica restrito à congregação da sessão', async () => {
    mockRequireAuth.mockResolvedValue({ id: 'u2', role: 'ADMIN_IGREJA', congregacao: { id: 'cong-a', nome: 'A', organizacaoId: 'org-a' } });
    mockCongregacaoFindFirst.mockResolvedValue({ id: 'cong-a', nome: 'A', organizacaoId: 'org-a' });

    const escopo = await getEscopo(req('http://localhost/api/membros'));
    expect(escopo.congregacaoId).toBe('cong-a');
  });

  it('usuário não troca a congregação pelo pedido do navegador', async () => {
    mockRequireAuth.mockResolvedValue({ id: 'u2', role: 'ADMIN_IGREJA', congregacao: { id: 'cong-a', nome: 'A', organizacaoId: 'org-a' } });
    mockCongregacaoFindFirst.mockResolvedValue({ id: 'cong-b', nome: 'B', organizacaoId: 'org-a' });

    await expect(getEscopo(null, 'cong-b')).rejects.toThrow('FORBIDDEN');
  });

  it('usuário sem vínculo ativo recebe 403', async () => {
    mockRequireAuth.mockResolvedValue({ id: 'u3', role: 'MEMBER' });
    mockRequireAuth.mockResolvedValue({ id: 'u3', role: 'MEMBER', congregacao: null });
    mockCongregacaoFindFirst.mockResolvedValue(null);

    await expect(getEscopo(null)).rejects.toThrow('FORBIDDEN');
  });
});

describe('getEscopo — master (SUPER_ADMIN)', () => {
  it('sem pedido enxerga todas (modo ALL, organizacaoId null)', async () => {
    mockRequireAuth.mockResolvedValue({ id: 'm1', role: 'SUPER_ADMIN' });
    mockCongregacaoFindMany.mockResolvedValue([]);

    const escopo = await getEscopo(req('http://localhost/api/membros'));
    expect(escopo.isMaster).toBe(true);
    expect(escopo.modo).toBe('ALL');
    expect(escopo.organizacaoId).toBeNull();
  });

  it('com pedido válido filtra a organização', async () => {
    mockRequireAuth.mockResolvedValue({ id: 'm1', role: 'SUPER_ADMIN' });
    mockCongregacaoFindFirst.mockResolvedValue({ id: 'cong-b', nome: 'B', organizacaoId: 'org-b' });

    const escopo = await getEscopo(req('http://localhost/api/membros?congregacaoId=cong-b'));
    expect(escopo.modo).toBe('SINGLE');
    expect(escopo.congregacaoId).toBe('cong-b');
    expect(escopo.organizacaoId).toBe('org-b');
  });

  it('com organização selecionada filtra pela organização e lista suas congregações', async () => {
    mockRequireAuth.mockResolvedValue({ id: 'm1', role: 'SUPER_ADMIN' });
    mockOrganizacaoFindFirst.mockResolvedValue({ id: 'org-b' });
    mockCongregacaoFindMany.mockResolvedValue([{ id: 'cong-b', nome: 'B', organizacaoId: 'org-b' }]);

    const escopo = await getEscopo(req('http://localhost/api/membros?congregacaoId=org-b'));
    expect(escopo.modo).toBe('SINGLE');
    expect(escopo.congregacaoId).toBeNull();
    expect(escopo.organizacaoId).toBe('org-b');
    expect(escopo.congregacoes).toHaveLength(1);
  });

  it('master com pedido de organização inexistente/inativa recebe 403', async () => {
    mockRequireAuth.mockResolvedValue({ id: 'm1', role: 'SUPER_ADMIN' });
    mockCongregacaoFindFirst.mockResolvedValue(null);

    await expect(getEscopo(null, 'cong-fantasma')).rejects.toThrow('FORBIDDEN');
  });
});

describe('filtroEscopo', () => {
  it('modo ALL gera filtro vazio', () => {
    expect(
      filtroEscopo({
        user: { id: 'm1', role: 'SUPER_ADMIN' },
        isMaster: true,
        modo: 'ALL',
        congregacaoId: null,
        organizacaoId: null,
        congregacoes: [],
      })
    ).toEqual({});
  });

  it('modo SINGLE filtra pela organização e congregação', () => {
    expect(
      filtroEscopo({
        user: { id: 'u1', role: 'SECRETARIA' },
        isMaster: false,
        modo: 'SINGLE',
        congregacaoId: 'cong-a',
        organizacaoId: 'org-a',
        congregacoes: [{ id: 'cong-a', nome: 'A', organizacaoId: 'org-a' }],
      })
    ).toEqual({ organizacaoId: 'org-a', congregacaoId: 'cong-a' });
  });
});

describe('organizacaoIdParaCriar', () => {
  it('não-master grava sempre na org do escopo, ignorando o body', () => {
    const id = organizacaoIdParaCriar(
      {
        user: { id: 'u1', role: 'SECRETARIA' },
        isMaster: false,
        modo: 'SINGLE',
        congregacaoId: 'cong-a',
        organizacaoId: 'org-a',
        congregacoes: [],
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
        congregacaoId: null,
        organizacaoId: null,
        congregacoes: [],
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
        congregacaoId: null,
        organizacaoId: null,
        congregacoes: [],
      })
    ).toThrow('ORG_REQUIRED');
  });
});

describe('garantirPertence', () => {
  const escopoA = {
    user: { id: 'u1', role: 'SECRETARIA' },
    isMaster: false,
    modo: 'SINGLE' as const,
    congregacaoId: 'cong-a',
    organizacaoId: 'org-a',
    congregacoes: [],
  };

  it('registro de outra organização lança FORBIDDEN com auditoria', async () => {
    await expect(
      garantirPertence(escopoA, { organizacaoId: 'org-a', congregacaoId: 'cong-b' }, { entidade: 'Aviso', entidadeId: 'av-1' })
    ).rejects.toThrow('FORBIDDEN');
    expect(mockWriteAudit).toHaveBeenCalledWith(
      expect.objectContaining({ acao: 'ACESSO_NEGADO', entidade: 'Aviso', organizacaoId: 'org-a' })
    );
  });

  it('registro da própria organização passa', async () => {
    await expect(
      garantirPertence(escopoA, { organizacaoId: 'org-a', congregacaoId: 'cong-a' })
    ).resolves.toBeUndefined();
  });

  it('registro inexistente (null) não bloqueia a resposta 404 da rota', async () => {
    await expect(garantirPertence(escopoA, null)).resolves.toBeUndefined();
  });

  it('master bypassa a checagem', async () => {
    await expect(
      garantirPertence(
        { user: { id: 'm1', role: 'SUPER_ADMIN' }, isMaster: true, modo: 'ALL', congregacaoId: null, organizacaoId: null, congregacoes: [] },
        { organizacaoId: 'org-z' }
      )
    ).resolves.toBeUndefined();
    expect(mockWriteAudit).not.toHaveBeenCalled();
  });

  it('usuário A não pode ler, editar ou excluir registro da congregação B', async () => {
    for (const acao of ['leitura', 'edição', 'exclusão']) {
      await expect(
        garantirPertence(escopoA, { organizacaoId: 'org-a', congregacaoId: 'cong-b' }, { entidade: 'Membro', entidadeId: acao })
      ).rejects.toThrow('FORBIDDEN');
    }
  });

  it('master acessa registros das congregações A e B', async () => {
    const escopoMaster = {
      user: { id: 'm1', role: 'SUPER_ADMIN' },
      isMaster: true,
      modo: 'ALL' as const,
      congregacaoId: null,
      organizacaoId: null,
      congregacoes: [],
    };
    await expect(garantirPertence(escopoMaster, { organizacaoId: 'org-a', congregacaoId: 'cong-a' })).resolves.toBeUndefined();
    await expect(garantirPertence(escopoMaster, { organizacaoId: 'org-b', congregacaoId: 'cong-b' })).resolves.toBeUndefined();
  });
});
