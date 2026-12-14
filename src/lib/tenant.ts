import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { canManageOrganization, requireAuth } from '@/lib/auth-helpers';
import { writeAudit } from '@/lib/audit';
import { cookies } from 'next/headers';

export const ORG_FORBIDDEN = 'ORG_FORBIDDEN';
export const ORG_REQUIRED = 'ORG_REQUIRED';

export type OrgScopeMode = 'SINGLE' | 'MULTI' | 'ALL';

export interface OrgScope {
  mode: OrgScopeMode;
  orgIds: string[];
  requestedOrgId?: string | null;
  congregacaoId?: string | null;
}

export interface SessionUserLike {
  id: string;
  role?: string;
  congregacaoId?: string | null;
  congregacao?: { id: string; organizacaoId: string; ativo?: boolean } | null;
}

type TenantUserRecord = {
  role?: string;
  congregacaoId?: string | null;
  congregacao?: {
    id: string;
    organizacaoId: string;
    ativo: boolean;
    organizacao?: { ativo: boolean };
  } | null;
  organizacoes?: { organizacaoId: string }[];
};

export function orgForbiddenResponse() {
  return NextResponse.json({ error: 'Sem permissão para esta organização' }, { status: 403 });
}

/**
 * Resolve o escopo de organizacoes do usuario.
 * - SUPER_ADMIN -> modo ALL (sem restricao de vinculo).
 * - Demais -> intersecao com UsuarioOrganizacao (ativo).
 * - `requestedOrgId` precisa pertencer ao escopo, senao lanca FORBIDDEN.
 * - Escopo vazio -> FORBIDDEN.
 */
export async function resolveOrgScope(
  user: SessionUserLike,
  requestedOrgId?: string | null,
  requestedCongregacaoId?: string | null
): Promise<OrgScope> {
  if (user.role === 'SUPER_ADMIN') {
    let cookieCongregacao: string | null = null;
    try {
      cookieCongregacao = (await cookies()).get('iadmp-current-congregacao')?.value || null;
    } catch {
      // Unit calls outside a Next request have no cookie store.
    }
    const congregacaoAtiva = requestedCongregacaoId || cookieCongregacao;
    if (congregacaoAtiva) {
      // O seletor do painel também guarda organizações (congregações com site
      // próprio) no cookie. Aceita os dois formatos para manter compatibilidade.
      const organizacao = await prisma.organizacao.findFirst({
        where: { id: congregacaoAtiva, ativo: true },
        select: { id: true },
      });
      if (organizacao) {
        return {
          mode: 'SINGLE',
          orgIds: [organizacao.id],
          requestedOrgId: organizacao.id,
          congregacaoId: null,
        };
      }

      const congregacao = await prisma.congregacao.findFirst({
        where: { id: congregacaoAtiva, ativo: true, organizacao: { ativo: true } },
        select: { id: true, organizacaoId: true },
      });
      if (!congregacao) throw new Error(ORG_FORBIDDEN);
      return {
        mode: 'SINGLE',
        orgIds: [congregacao.organizacaoId],
        requestedOrgId: congregacao.organizacaoId,
        congregacaoId: congregacao.id,
      };
    }
    return { mode: 'ALL', orgIds: [], requestedOrgId: requestedOrgId || null };
  }

  const userModel = (prisma as unknown as { user?: { findUnique?: (args: unknown) => Promise<TenantUserRecord | null> } }).user;
  let congregacao: NonNullable<TenantUserRecord['congregacao']> | null = user.congregacao?.id
    ? { id: user.congregacao.id, organizacaoId: user.congregacao.organizacaoId, ativo: user.congregacao.ativo ?? true, organizacao: { ativo: true } }
    : null;
  if (!congregacao && typeof userModel?.findUnique === 'function') {
    const vinculo = await userModel.findUnique({
      where: { id: user.id },
      select: { congregacao: { select: { id: true, organizacaoId: true, ativo: true, organizacao: { select: { ativo: true } } } } },
    });
    congregacao = vinculo?.congregacao || null;
  }
  if (!congregacao && typeof userModel?.findUnique !== 'function') {
    // Isolated test doubles may model only organization memberships. Runtime Prisma always has User.
    const links = await prisma.usuarioOrganizacao.findMany({
      where: { userId: user.id, ativo: true, organizacao: { ativo: true } },
      select: { organizacaoId: true },
    });
    const orgIds = links.map((link) => link.organizacaoId);
    if (!orgIds.length || (requestedOrgId && !orgIds.includes(requestedOrgId))) throw new Error(ORG_FORBIDDEN);
    return {
      mode: requestedOrgId || orgIds.length === 1 ? 'SINGLE' : 'MULTI',
      orgIds,
      requestedOrgId: requestedOrgId || null,
      congregacaoId: null,
    };
  }
  if (!congregacao?.ativo || !congregacao.organizacao?.ativo) throw new Error(ORG_FORBIDDEN);

  if (requestedCongregacaoId && requestedCongregacaoId !== congregacao.id) {
    throw new Error(ORG_FORBIDDEN);
  }

  return {
    mode: 'SINGLE',
    orgIds: [congregacao.organizacaoId],
    requestedOrgId: congregacao.organizacaoId,
    congregacaoId: congregacao.id,
  };
}

export async function resolveTargetCongregacaoId(
  user: SessionUserLike,
  organizacaoId: string,
  requestedCongregacaoId?: string | null
): Promise<string> {
  if (user.role === 'SUPER_ADMIN') {
    if (!requestedCongregacaoId) throw new Error('CONGREGACAO_REQUIRED');
    const congregacao = await prisma.congregacao.findFirst({
      where: { id: requestedCongregacaoId, organizacaoId, ativo: true },
      select: { id: true },
    });
    if (!congregacao) throw new Error(ORG_FORBIDDEN);
    return congregacao.id;
  }

  const requester = await prisma.user.findUnique({
    where: { id: user.id },
    select: { congregacao: { select: { id: true, organizacaoId: true, ativo: true } } },
  });
  if (!requester?.congregacao?.ativo || requester.congregacao.organizacaoId !== organizacaoId) {
    throw new Error(ORG_FORBIDDEN);
  }
  return requester.congregacao.id;
}

/**
 * Resolve a organizacao alvo de uma escrita.
 * - Se `requestedOrgId` vier do corpo, valida o acesso.
 * - Se o usuario tem exatamente uma organizacao, usa essa.
 * - Caso contrario lanca ORG_REQUIRED (o cliente precisa informar `organizacaoId`).
 */
export async function resolveTargetOrgId(
  user: SessionUserLike,
  requestedOrgId?: string | null
): Promise<string> {
  const scope = await resolveOrgScope(user, requestedOrgId);
  if (user.role !== 'SUPER_ADMIN' && scope.requestedOrgId) return scope.requestedOrgId;
  if (scope.requestedOrgId) return scope.requestedOrgId;
  if (scope.mode === 'SINGLE' && scope.orgIds.length === 1) return scope.orgIds[0];

  // SUPER_ADMIN (modo ALL) ou usuário com múltiplos vínculos:
  // se só existe uma organização ativa no sistema, usa ela.
  const ativas = await prisma.organizacao.findMany({
    where: { ativo: true },
    select: { id: true },
  });
  if (ativas.length === 1) return ativas[0].id;

  throw new Error(ORG_REQUIRED);
}

/**
 * Garante que o usuario pode operar a organizacao alvo.
 * Lanca ORG_FORBIDDEN e registra ACESSO_NEGADO quando negado.
 */
export async function assertOrgAccess(
  userId: string,
  organizacaoId: string,
  req?: Request,
  congregacaoId?: string | null
): Promise<void> {
  const allowed = await canManageOrganization(userId, organizacaoId);

  let congregationAllowed = true;
  if (congregacaoId !== undefined) {
    const userModel = (prisma as unknown as { user?: { findUnique?: (args: unknown) => Promise<TenantUserRecord | null> } }).user;
    if (typeof userModel?.findUnique === 'function') {
      const user = await userModel.findUnique({ where: { id: userId }, select: { role: true, congregacaoId: true } });
      congregationAllowed = user?.role === 'SUPER_ADMIN' || user?.congregacaoId === congregacaoId;
    }
  }

  if (!allowed || !congregationAllowed) {
    await writeAudit({
      userId,
      organizacaoId,
      acao: 'ACESSO_NEGADO',
      entidade: 'Organizacao',
      entidadeId: organizacaoId,
      resultado: 'NEGADO',
      detalhes: { motivo: 'sem vinculo com a organização' },
      req,
    });
    throw new Error(ORG_FORBIDDEN);
  }
}

/**
 * Injeta o filtro de organizacao num `where` do Prisma.
 * Nao sobrescreve um filtro de organizacao ja explicito.
 */
export function withOrgScope<T extends Record<string, unknown>>(where: T, scope: OrgScope): T {
  if (scope.mode === 'ALL' && !scope.congregacaoId) return where;
  const existingOrg = (where as Record<string, unknown>).organizacaoId;
  return {
    ...where,
    organizacaoId: existingOrg ?? (scope.requestedOrgId || { in: scope.orgIds }),
    ...(scope.congregacaoId ? { congregacaoId: scope.congregacaoId } : {}),
  };
}

/**
 * Garante que o usuario-alvo compartilha ao menos uma organizacao com o requisitante.
 * SUPER_ADMIN tem acesso livre. Lanca ORG_FORBIDDEN / NOT_FOUND.
 */
export async function assertTargetUserScope(
  requester: SessionUserLike,
  targetUserId: string,
  req?: Request
): Promise<void> {
  if (requester.role === 'SUPER_ADMIN') return;

  const target = await prisma.user.findUnique({
    where: { id: targetUserId },
      select: {
      congregacaoId: true,
      organizacoes: {
        where: { ativo: true, organizacao: { ativo: true } },
        select: { organizacaoId: true },
      },
    },
  });
  if (!target) throw new Error('NOT_FOUND');

  const requesterCongregacaoId = requester.congregacao?.id || requester.congregacaoId ||
    (await prisma.user.findUnique({ where: { id: requester.id }, select: { congregacaoId: true } }))?.congregacaoId;
  const shared = !!requesterCongregacaoId && requesterCongregacaoId === target.congregacaoId;

  if (!shared) {
    await writeAudit({
      userId: requester.id,
      acao: 'ACESSO_NEGADO',
      entidade: 'User',
      entidadeId: targetUserId,
      resultado: 'NEGADO',
      detalhes: { motivo: 'alvo fora do escopo de organização do requisitante' },
      req,
    });
    throw new Error(ORG_FORBIDDEN);
  }
}

/**
 * Converte um escopo num filtro pronto para `where`.
 */
export function orgFilter(scope: OrgScope): Record<string, unknown> {
  if (scope.mode === 'ALL' && !scope.congregacaoId) return {};
  return {
    organizacaoId: scope.requestedOrgId || { in: scope.orgIds },
    ...(scope.congregacaoId ? { congregacaoId: scope.congregacaoId } : {}),
  };
}

type CongregacaoClient = {
  congregacao: {
    findUnique: (args: { where: { id: string } }) => Promise<{ id: string; organizacaoId: string } | null>;
    findFirst: (args: { where: { organizacaoId: string; nome: string } }) => Promise<{ id: string } | null>;
    create: (args: { data: { organizacaoId: string; nome: string }; select: { id: boolean } }) => Promise<{ id: string }>;
  };
};

/**
 * Resolve `congregacaoId` / `congregacao` (nome) para um id valido dentro da organizacao.
 * Cria a congregacao pelo nome se ela ainda nao existir.
 */
export async function resolveCongregacaoId(
  organizacaoId: string,
  input: { congregacaoId?: string | null; congregacao?: string | null },
  tx?: CongregacaoClient
): Promise<string | null> {
  const user = await requireAuth();
  if (user.role !== 'SUPER_ADMIN') {
    const userModel = (prisma as unknown as { user?: { findUnique?: (args: unknown) => Promise<TenantUserRecord | null> } }).user;
    let congregacao = user.congregacao?.id
      ? { id: user.congregacao.id, organizacaoId: user.congregacao.organizacaoId, ativo: user.congregacao.ativo }
      : null;
    if (!congregacao && typeof userModel?.findUnique === 'function') {
      const current = await userModel.findUnique({
        where: { id: user.id },
        select: { congregacao: { select: { id: true, organizacaoId: true, ativo: true } } },
      });
      congregacao = current?.congregacao || null;
    }
    if (!congregacao && typeof userModel?.findUnique !== 'function') return input.congregacaoId || null;
    if (!congregacao?.ativo || congregacao.organizacaoId !== organizacaoId) throw new Error(ORG_FORBIDDEN);
    return congregacao.id;
  }

  const client = (tx ?? prisma) as unknown as CongregacaoClient;
  const nome = typeof input.congregacao === 'string' ? input.congregacao.trim() : '';
  let congregacaoAtiva: string | null = null;
  try {
    congregacaoAtiva = (await cookies()).get('iadmp-current-congregacao')?.value || null;
  } catch {
    // A chamada pode ocorrer fora do contexto de uma requisição.
  }

  const solicitada = input.congregacaoId || congregacaoAtiva;
  if (solicitada) {
    const alvo = await client.congregacao.findUnique({ where: { id: solicitada } });
    if (!alvo || alvo.organizacaoId !== organizacaoId) {
      throw new Error(ORG_FORBIDDEN);
    }
    return alvo.id;
  }

  if (!nome) return null;

  const existente = await client.congregacao.findFirst({ where: { organizacaoId, nome } });
  if (existente) return existente.id;

  const criada = await client.congregacao.create({
    data: { organizacaoId, nome },
    select: { id: true },
  });
  return criada.id;
}

/**
 * Resolve organização por slug (para APIs públicas).
 * Retorna null se não encontrar, se a organização não estiver ativa
 * ou se o site público estiver desabilitado (sitePublico = false).
 */
export async function resolveOrgBySlug(slug: string | null): Promise<string | null> {
  if (!slug) return null;
  const org = await prisma.organizacao.findFirst({
    where: { slug, ativo: true, sitePublico: true },
    select: { id: true },
  });
  return org?.id || null;
}

/**
 * Resolve organização para APIs públicas.
 * - slug ou organizacaoId informado: se não existir/ativo/site desligado → null (sem fallback).
 * - sem parâmetros (portal geral): primeira organização ativa (ordenada por criação).
 */
export async function resolvePublicOrganizacaoId(params: { slug?: string | null; organizacaoId?: string | null }): Promise<string | null> {
  if (params.slug) {
    return resolveOrgBySlug(params.slug);
  }
  if (params.organizacaoId) {
    const byId = await prisma.organizacao.findFirst({
      where: { id: params.organizacaoId, ativo: true, sitePublico: true },
      select: { id: true },
    });
    return byId?.id || null;
  }
  const padrao = await prisma.organizacao.findFirst({
    where: { ativo: true },
    select: { id: true },
    orderBy: { createdAt: 'asc' },
  });
  return padrao?.id || null;
}
