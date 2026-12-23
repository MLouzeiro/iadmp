import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth-helpers';
import { writeAudit } from '@/lib/audit';
import { cookies } from 'next/headers';

export interface CongregacaoEscopo {
  id: string;
  nome: string;
  organizacaoId: string;
}

export interface EscopoSessao {
  user: { id: string; email?: string | null; name?: string | null; role: string };
  isMaster: boolean;
  modo: 'ALL' | 'SINGLE';
  congregacaoId: string | null;
  organizacaoId: string | null;
  congregacoes: CongregacaoEscopo[];
}

function congregacaoDaRequest(request?: Request | { url: string } | null): string | null {
  if (!request) return null;
  try {
    return new URL(request.url).searchParams.get('congregacaoId');
  } catch {
    return null;
  }
}

async function auditarNegado(
  userId: string,
  congregacaoId: string | null,
  request?: Request | { url: string } | null,
  motivo = 'fora do escopo de congregação'
) {
  await writeAudit({
    userId,
    organizacaoId: undefined,
    acao: 'ACESSO_NEGADO',
    entidade: 'Congregacao',
    entidadeId: congregacaoId,
    resultado: 'NEGADO',
    detalhes: { motivo },
    req: request as Request | undefined,
  });
}

/** Resolves congregation access from the current session; non-master scope never comes from the browser. */
export async function getEscopo(
  request?: Request | { url: string } | null,
  solicitado?: string | null
): Promise<EscopoSessao> {
  const user = await requireAuth();
  const isMaster = user.role === 'SUPER_ADMIN';
  const pedido = solicitado ?? congregacaoDaRequest(request);

  if (isMaster) {
    let cookieCongregacao: string | null = null;
    try {
      cookieCongregacao = (await cookies()).get('iadmp-current-congregacao')?.value || null;
    } catch {
      // Unit calls outside a Next request have no cookie store.
    }
    const congregacaoAtiva = pedido || cookieCongregacao;
    if (congregacaoAtiva) {
      // O seletor do painel guarda a congregação-organização no cookie; aceita
      // tanto uma organização (site próprio) quanto uma congregação interna.
      const organizacao = await prisma.organizacao.findFirst({
        where: { id: congregacaoAtiva, ativo: true },
        select: { id: true },
      });
      if (organizacao) {
        const congregacoes = await prisma.congregacao.findMany({
          where: { organizacaoId: organizacao.id, ativo: true },
          select: { id: true, nome: true, organizacaoId: true },
          orderBy: { nome: 'asc' },
        });
        return {
          user,
          isMaster,
          modo: 'SINGLE',
          congregacaoId: null,
          organizacaoId: organizacao.id,
          congregacoes,
        };
      }

      const congregacao = await prisma.congregacao.findFirst({
        where: { id: congregacaoAtiva, ativo: true, organizacao: { ativo: true } },
        select: { id: true, nome: true, organizacaoId: true },
      });
      if (!congregacao) {
        await auditarNegado(user.id, congregacaoAtiva, request, 'master solicitou congregação inexistente ou inativa');
        throw new Error('FORBIDDEN');
      }
      return {
        user,
        isMaster,
        modo: 'SINGLE',
        congregacaoId: congregacao.id,
        organizacaoId: congregacao.organizacaoId,
        congregacoes: [congregacao],
      };
    }

    const congregacoes = await prisma.congregacao.findMany({
      where: { ativo: true, organizacao: { ativo: true } },
      select: { id: true, nome: true, organizacaoId: true },
      orderBy: [{ organizacao: { nome: 'asc' } }, { nome: 'asc' }],
    });
    return { user, isMaster, modo: 'ALL', congregacaoId: null, organizacaoId: null, congregacoes };
  }

  const congregacao = await prisma.congregacao.findFirst({
    where: {
      id: user.congregacao?.id || '__sem_congregacao__',
      ativo: true,
      organizacao: { ativo: true },
    },
    select: { id: true, nome: true, organizacaoId: true },
  });

  if (!congregacao) {
    await auditarNegado(user.id, user.congregacao?.id || null, request, 'usuário sem congregação ativa');
    throw new Error('FORBIDDEN');
  }

  if (user.congregacao?.id && congregacao.id !== user.congregacao.id) {
    await auditarNegado(user.id, congregacao.id, request, 'vínculo da sessão não corresponde à congregação consultada');
    throw new Error('FORBIDDEN');
  }

  if (pedido && pedido !== congregacao.id) {
    await auditarNegado(user.id, pedido, request, 'tentativa de selecionar outra congregação');
    throw new Error('FORBIDDEN');
  }

  return {
    user,
    isMaster,
    modo: 'SINGLE',
    congregacaoId: congregacao.id,
    organizacaoId: congregacao.organizacaoId,
    congregacoes: [congregacao],
  };
}

export function filtroEscopo(escopo: EscopoSessao): Record<string, unknown> {
  if (escopo.isMaster && escopo.modo === 'ALL') return {};
  const filtro: Record<string, unknown> = {};
  if (escopo.organizacaoId) filtro.organizacaoId = escopo.organizacaoId;
  if (escopo.congregacaoId) filtro.congregacaoId = escopo.congregacaoId;
  return filtro;
}

export async function garantirPertence(
  escopo: EscopoSessao,
  registro: { organizacaoId?: string | null; congregacaoId?: string | null } | null | undefined,
  opts?: { entidade?: string; entidadeId?: string | null; req?: Request }
): Promise<void> {
  if (escopo.isMaster) return;
  if (!registro) return;

  if (
    !escopo.congregacaoId ||
    registro.congregacaoId !== escopo.congregacaoId ||
    (registro.organizacaoId && registro.organizacaoId !== escopo.organizacaoId)
  ) {
    await writeAudit({
      userId: escopo.user.id,
      organizacaoId: registro.organizacaoId ?? escopo.organizacaoId,
      acao: 'ACESSO_NEGADO',
      entidade: opts?.entidade || 'Registro',
      entidadeId: opts?.entidadeId ?? null,
      resultado: 'NEGADO',
      detalhes: { motivo: 'registro pertence a outra congregação ou não tem congregação definida' },
      req: opts?.req,
    });
    throw new Error('FORBIDDEN');
  }
}

export function organizacaoIdParaCriar(escopo: EscopoSessao, solicitado?: string | null): string {
  if (!escopo.isMaster) {
    if (escopo.organizacaoId) return escopo.organizacaoId;
    throw new Error('FORBIDDEN');
  }
  if (escopo.organizacaoId) return escopo.organizacaoId;
  if (solicitado) return solicitado;
  throw new Error('ORG_REQUIRED');
}

export function congregacaoIdParaCriar(escopo: EscopoSessao, solicitado?: string | null): string {
  if (!escopo.isMaster) {
    if (escopo.congregacaoId) return escopo.congregacaoId;
    throw new Error('FORBIDDEN');
  }
  if (escopo.congregacaoId) return escopo.congregacaoId;
  if (solicitado) return solicitado;
  throw new Error('CONGREGACAO_REQUIRED');
}

/**
 * Escopo para modelos ligados só à organização (sem `congregacaoId`):
 * canais oficiais, pregações e versículos.
 * - SUPER_ADMIN: sem restrição; o filtro vem só do `?organizacaoId` explícito.
 * - Demais: a organização da própria congregação (via `getEscopo`). Vínculos
 *   extras em `UsuarioOrganizacao` não liberam outras organizações.
 */
export interface EscopoOrganizacao {
  user: EscopoSessao['user'];
  isMaster: boolean;
  organizacaoId: string | null;
}

export async function getEscopoOrganizacao(request?: Request | { url: string } | null): Promise<EscopoOrganizacao> {
  const user = await requireAuth();
  if (user.role === 'SUPER_ADMIN') return { user, isMaster: true, organizacaoId: null };
  const escopo = await getEscopo(request);
  return { user: escopo.user, isMaster: false, organizacaoId: escopo.organizacaoId };
}

/** Nega (com auditoria) registro de outra organização. SUPER_ADMIN passa sempre. */
export async function garantirOrganizacao(
  escopo: EscopoOrganizacao,
  organizacaoId: string | null | undefined,
  opts?: { entidade?: string; entidadeId?: string | null; req?: Request }
): Promise<void> {
  if (escopo.isMaster) return;
  if (organizacaoId && organizacaoId === escopo.organizacaoId) return;
  await writeAudit({
    userId: escopo.user.id,
    organizacaoId: organizacaoId ?? escopo.organizacaoId,
    acao: 'ACESSO_NEGADO',
    entidade: opts?.entidade || 'Organizacao',
    entidadeId: opts?.entidadeId ?? organizacaoId ?? null,
    resultado: 'NEGADO',
    detalhes: { motivo: 'registro pertence a outra organização' },
    req: opts?.req,
  });
  throw new Error('FORBIDDEN');
}

/** Filtro `where` de listagem; `solicitado` de outra organização é negado. */
export async function filtroOrganizacao(
  escopo: EscopoOrganizacao,
  solicitado?: string | null,
  opts?: { entidade?: string; req?: Request }
): Promise<{ organizacaoId?: string }> {
  if (escopo.isMaster) return solicitado ? { organizacaoId: solicitado } : {};
  if (solicitado) await garantirOrganizacao(escopo, solicitado, opts);
  return { organizacaoId: escopo.organizacaoId as string };
}
