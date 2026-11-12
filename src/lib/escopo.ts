import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth-helpers';
import { writeAudit } from '@/lib/audit';

/**
 * Escopo multi-tenant unificado do painel.
 *
 * Regras:
 * - SUPER_ADMIN (master): pode filtrar por qualquer organizacao ativa
 *   (`organizacaoId` na query/body). Sem parametro, enxerga todas (modo ALL).
 * - Demais perfis: o organizacaoId vem SEMPRE dos vinculos ativos da sessao
 *   (banco, nao JWT). Um `solicitado` (query/body) so e aceito se pertencer
 *   aos vinculos do usuario — probe para outra organizacao responde 403.
 * - Usuario sem vinculo ativo: 403.
 */
export interface EscopoSessao {
  user: { id: string; email?: string | null; name?: string | null; role: string };
  isMaster: boolean;
  /** ALL = master sem filtro; SINGLE = uma organizacao fixa. */
  modo: 'ALL' | 'SINGLE';
  /** null em modo ALL; senao a organizacao ativa do escopo. */
  organizacaoId: string | null;
  organizacoes: { id: string; nome: string }[];
}

function organizacaoIdDaRequest(request?: Request | null): string | null {
  if (!request) return null;
  try {
    const url = new URL(request.url);
    return url.searchParams.get('organizacaoId');
  } catch {
    return null;
  }
}

/**
 * Monta o escopo da requisicao a partir da sessao.
 * `solicitado` = organizacaoId que veio do cliente (query ou body). Para
 * nao-master, so e honrado se pertencer aos vinculos do usuario.
 */
export async function getEscopo(
  request?: Request | NextRequestLike | null,
  solicitado?: string | null
): Promise<EscopoSessao> {
  const user = await requireAuth();
  const isMaster = user.role === 'SUPER_ADMIN';

  const vinculos = await prisma.usuarioOrganizacao.findMany({
    where: { userId: user.id, ativo: true, organizacao: { ativo: true } },
    select: { organizacao: { select: { id: true, nome: true } } },
    orderBy: { createdAt: 'asc' },
  });
  const organizacoes = vinculos.map((v) => ({ id: v.organizacao.id, nome: v.organizacao.nome }));

  const pedido = solicitado ?? organizacaoIdDaRequest(request as Request | null);

  if (isMaster) {
    if (pedido) {
      const org = await prisma.organizacao.findFirst({
        where: { id: pedido, ativo: true },
        select: { id: true, nome: true },
      });
      if (!org) {
        await writeAudit({
          userId: user.id,
          organizacaoId: pedido,
          acao: 'ACESSO_NEGADO',
          entidade: 'Organizacao',
          entidadeId: pedido,
          resultado: 'NEGADO',
          detalhes: { motivo: 'master solicitou organização inexistente ou inativa' },
          req: request as Request | undefined,
        });
        throw new Error('FORBIDDEN');
      }
      return { user, isMaster, modo: 'SINGLE', organizacaoId: org.id, organizacoes: [org] };
    }
    return { user, isMaster, modo: 'ALL', organizacaoId: null, organizacoes };
  }

  if (organizacoes.length === 0) {
    await writeAudit({
      userId: user.id,
      acao: 'ACESSO_NEGADO',
      entidade: 'Organizacao',
      resultado: 'NEGADO',
      detalhes: { motivo: 'usuário sem vínculo ativo com qualquer organização' },
      req: request as Request | undefined,
    });
    throw new Error('FORBIDDEN');
  }

  if (pedido) {
    const permitido = organizacoes.find((o) => o.id === pedido);
    if (!permitido) {
      await writeAudit({
        userId: user.id,
        organizacaoId: pedido,
        acao: 'ACESSO_NEGADO',
        entidade: 'Organizacao',
        entidadeId: pedido,
        resultado: 'NEGADO',
        detalhes: { motivo: 'solicitação de organização fora dos vínculos do usuário' },
        req: request as Request | undefined,
      });
      throw new Error('FORBIDDEN');
    }
    return { user, isMaster, modo: 'SINGLE', organizacaoId: permitido.id, organizacoes };
  }

  return {
    user,
    isMaster,
    modo: 'SINGLE',
    organizacaoId: organizacoes[0].id,
    organizacoes,
  };
}

/** Filtro Prisma de listagem a partir do escopo (ALL = sem filtro). */
export function filtroEscopo(escopo: EscopoSessao): Record<string, unknown> {
  return escopo.organizacaoId ? { organizacaoId: escopo.organizacaoId } : {};
}

/**
 * Garante que um registro lido/editado/excluido pertence ao escopo.
 * Nao-master com registro de outra organizacao -> 403 + auditoria ACESSO_NEGADO.
 * Master bypassa (ve tudo).
 */
export async function garantirPertence(
  escopo: EscopoSessao,
  registro: { organizacaoId?: string | null } | null | undefined,
  opts?: { entidade?: string; entidadeId?: string | null; req?: Request }
): Promise<void> {
  if (escopo.isMaster) return;
  if (!registro) return;

  const orgRegistro = registro.organizacaoId ?? null;
  if (orgRegistro && escopo.organizacaoId && orgRegistro !== escopo.organizacaoId) {
    await writeAudit({
      userId: escopo.user.id,
      organizacaoId: orgRegistro,
      acao: 'ACESSO_NEGADO',
      entidade: opts?.entidade || 'Registro',
      entidadeId: opts?.entidadeId ?? null,
      resultado: 'NEGADO',
      detalhes: { motivo: 'registro fora da organização do usuário' },
      req: opts?.req,
    });
    throw new Error('FORBIDDEN');
  }
}

/** organizacaoId efetivo para gravar em criacao (ignora o que vier do body para nao-master). */
export function organizacaoIdParaCriar(
  escopo: EscopoSessao,
  solicitado?: string | null
): string {
  if (escopo.isMaster && solicitado) return solicitado;
  if (escopo.organizacaoId) return escopo.organizacaoId;
  if (escopo.isMaster) {
    throw new Error('ORG_REQUIRED');
  }
  throw new Error('FORBIDDEN');
}

interface NextRequestLike {
  url: string;
}
