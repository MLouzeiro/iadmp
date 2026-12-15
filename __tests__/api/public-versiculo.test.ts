/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET as versiculoGET } from '@/app/api/public/versiculo/route';
import { prisma } from '@/lib/prisma';
import { resolvePublicOrganizacaoId } from '@/lib/tenant';
import { slotDiarioFortaleza } from '@/lib/versiculos';

jest.mock('@/lib/prisma', () => ({
  prisma: {
    versiculoDiario: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
    },
    versiculoHistorico: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      upsert: jest.fn(),
    },
  },
}));

jest.mock('@/lib/tenant', () => ({
  resolvePublicOrganizacaoId: jest.fn(),
}));

const mockResolveOrg = resolvePublicOrganizacaoId as jest.Mock;
const mockVersiculosFindMany = prisma.versiculoDiario.findMany as jest.Mock;
const mockVersiculosFindFirst = prisma.versiculoDiario.findFirst as jest.Mock;
const mockHistoricoFindFirst = prisma.versiculoHistorico.findFirst as jest.Mock;
const mockHistoricoFindMany = prisma.versiculoHistorico.findMany as jest.Mock;
const mockHistoricoUpsert = prisma.versiculoHistorico.upsert as jest.Mock;

const versiculo = {
  id: 'v1',
  referencia: 'Salmos 23:1',
  versiculo: 'O Senhor é o meu pastor.',
  reflexao: 'Confie no cuidado de Deus.',
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-06-10T15:00:00.000Z'));
  mockResolveOrg.mockResolvedValue('org-a');
  mockVersiculosFindMany.mockResolvedValue([{ id: 'v1' }]);
  mockHistoricoFindFirst.mockResolvedValue(null);
  mockHistoricoFindMany.mockResolvedValue([]);
  mockVersiculosFindFirst.mockResolvedValue(versiculo);
  mockHistoricoUpsert.mockResolvedValue({});
});

afterEach(() => {
  jest.useRealTimers();
});

describe('GET /api/public/versiculo', () => {
  it('sem organização retorna versículo nulo e próximo horário diário', async () => {
    mockResolveOrg.mockResolvedValueOnce(null);

    const res = await versiculoGET(new NextRequest('http://localhost/api/public/versiculo'));

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.versiculo).toBeNull();
    expect(body.proximoEm).toBe('2026-06-11T03:00:00.000Z');
    expect(body.slot).toBe(slotDiarioFortaleza(new Date('2026-06-10T15:00:00.000Z')));
  });

  it('reutiliza o versículo já sorteado hoje, sem trocar a cada requisição', async () => {
    mockHistoricoFindFirst.mockResolvedValueOnce({ versiculo });

    const res = await versiculoGET(new NextRequest('http://localhost/api/public/versiculo'));

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.versiculo).toEqual(versiculo);
    expect(mockHistoricoFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          slot: slotDiarioFortaleza(new Date('2026-06-10T15:00:00.000Z')),
          versiculo: { organizacaoId: 'org-a', ativo: true },
        },
      })
    );
    expect(mockVersiculosFindFirst).not.toHaveBeenCalled();
    expect(mockHistoricoUpsert).not.toHaveBeenCalled();
  });

  it('sorteia, grava no slot diário e retorna o próximo horário', async () => {
    mockHistoricoFindMany.mockResolvedValueOnce([{ versiculoId: 'v0' }]);
    mockVersiculosFindFirst.mockResolvedValueOnce({ ...versiculo, createdAt: new Date() });

    const res = await versiculoGET(new NextRequest('http://localhost/api/public/versiculo'));

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.versiculo).toEqual(versiculo);
    expect(body.proximoEm).toBe('2026-06-11T03:00:00.000Z');
    expect(mockVersiculosFindFirst).toHaveBeenCalledWith({
      where: { organizacaoId: 'org-a', ativo: true, id: { notIn: ['v0'] } },
      orderBy: { createdAt: 'asc' },
    });
    expect(mockHistoricoUpsert).toHaveBeenCalledWith({
      where: {
        versiculoId_slot: {
          versiculoId: 'v1',
          slot: slotDiarioFortaleza(new Date('2026-06-10T15:00:00.000Z')),
        },
      },
      update: {},
      create: {
        versiculoId: 'v1',
        slot: slotDiarioFortaleza(new Date('2026-06-10T15:00:00.000Z')),
      },
    });
  });

  it('sem versículos ativos retorna nulo sem consultar histórico', async () => {
    mockVersiculosFindMany.mockResolvedValueOnce([]);

    const res = await versiculoGET(new NextRequest('http://localhost/api/public/versiculo'));

    expect(res.status).toBe(200);
    expect((await res.json()).versiculo).toBeNull();
    expect(mockHistoricoFindFirst).not.toHaveBeenCalled();
  });
});
