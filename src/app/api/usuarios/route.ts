import { NextResponse } from 'next/server';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { Prisma, Role } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission, canAssignRole, canManageOrganization } from '@/lib/auth-helpers';
import { assertOrgAccess, resolveOrgScope, ORG_FORBIDDEN, orgForbiddenResponse } from '@/lib/tenant';

const criarUsuarioSchema = z.object({
  name: z.string().min(1, 'Nome é obrigatório'),
  email: z.string().email('E-mail inválido'),
  telefone: z.string().nullable().optional(),
  password: z.string().min(6, 'Senha deve ter no mínimo 6 caracteres'),
  confirmPassword: z.string(),
  role: z.string().min(1, 'Perfil é obrigatório'),
  congregacaoId: z.string().optional(),
  perfilId: z.string().optional(),
  organizacoes: z.array(z.string()).optional().default([]),
  permissoes: z.record(z.string(), z.boolean()).optional(),
  ativo: z.boolean().optional(),
}).refine((data) => data.password === data.confirmPassword, {
  message: 'Senhas não conferem',
  path: ['confirmPassword'],
}).refine((data) => data.role === 'SUPER_ADMIN' || data.organizacoes.length > 0 || !!data.congregacaoId, {
  message: 'Selecione uma congregação',
  path: ['congregacaoId'],
});

export async function GET(request: Request) {
  try {
    const user = await requireAuth();
    if (!(await hasPermission(user.id, 'usuarios', 'visualizar'))) {
      return NextResponse.json({ error: 'Sem permissão para visualizar usuários' }, { status: 403 });
    }
    const { searchParams } = new URL(request.url);
    const search = searchParams.get('search') || '';
    const role = searchParams.get('role') || '';
    const organizacaoId = searchParams.get('organizacaoId') || '';
    const congregacaoId = searchParams.get('congregacaoId') || '';
    const ativo = searchParams.get('ativo');
    const page = parseInt(searchParams.get('page') || '1');
    // Teto de 2000: protege o banco sem quebrar telas que listam todos os membros.
    const limit = Math.min(Math.max(parseInt(searchParams.get('limit') || '20') || 20, 1), 2000);

    const where: Prisma.UserWhereInput = {};

    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
      ];
    }
    if (role) {
      if (!Object.values(Role).includes(role as Role)) {
        return NextResponse.json({ error: 'Perfil inválido' }, { status: 400 });
      }
      where.role = role as Role;
    }
    if (ativo !== null && ativo !== undefined && ativo !== '') {
      where.ativo = ativo === 'true';
    }

    const isSuperAdmin = user.role === 'SUPER_ADMIN';
    const scope = isSuperAdmin && !congregacaoId
      ? {
          mode: 'ALL' as const,
          orgIds: [] as string[],
          requestedOrgId: organizacaoId || null,
          congregacaoId: null,
        }
      : await resolveOrgScope(user, organizacaoId || null, congregacaoId || null);
    if (scope.mode !== 'ALL') {
      where.organizacoes = { some: { organizacaoId: { in: scope.orgIds } } };
    } else if (scope.requestedOrgId) {
      where.organizacoes = { some: { organizacaoId: scope.requestedOrgId } };
    }
    if (scope.congregacaoId) where.congregacaoId = scope.congregacaoId;

    const [usuarios, total] = await Promise.all([
      prisma.user.findMany({
        where,
        select: {
          id: true,
          name: true,
          email: true,
          telefone: true,
          role: true,
          ativo: true,
          createdAt: true,
          perfil: { select: { nome: true } },
          organizacoes: {
            include: { organizacao: { select: { id: true, nome: true } } },
          },
          congregacao: { select: { id: true, nome: true, organizacaoId: true } },
        },
        orderBy: { name: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.user.count({ where }),
    ]);

    const safe = usuarios.map(u => ({
      ...u,
      passwordHash: undefined,
      perfilNome: u.perfil?.nome || null,
      organizacoes: u.organizacoes.map(uo => ({
        id: uo.organizacao.id,
        nome: uo.organizacao.nome,
      })),
      congregacao: u.congregacao,
    }));

    return NextResponse.json({ usuarios: safe, total, page, limit });
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
      if (error.message === 'FORBIDDEN') return NextResponse.json({ error: 'Acesso negado' }, { status: 403 });
      if (error.message === ORG_FORBIDDEN) return orgForbiddenResponse();
    }
    return NextResponse.json({ error: 'Erro ao buscar usuários' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const requester = await requireAuth();

    const canCreate = await hasPermission(requester.id, 'Usuarios', 'criar');
    if (!canCreate && requester.role !== 'SUPER_ADMIN') {
      return NextResponse.json({ error: 'Sem permissão para criar usuários' }, { status: 403 });
    }

    const body = await request.json();
    const validated = criarUsuarioSchema.parse(body);

    if (requester.role !== 'SUPER_ADMIN') {
      if (validated.role === 'SUPER_ADMIN') {
        return NextResponse.json({ error: 'Somente o MASTER pode criar outro MASTER' }, { status: 403 });
      }
      const allowed = await canAssignRole(requester.id, validated.role);
      if (!allowed) {
        return NextResponse.json({ error: 'Não e permitido atribuir este perfil' }, { status: 403 });
      }
    }

    const existing = await prisma.user.findUnique({ where: { email: validated.email } });
    if (existing) {
      return NextResponse.json({ error: 'Este email já esta cadastrado' }, { status: 409 });
    }

    const requesterScope = requester.role === 'SUPER_ADMIN'
      ? null
      : await prisma.user.findUnique({
          where: { id: requester.id },
          select: { congregacao: { select: { id: true, organizacaoId: true, ativo: true } } },
        });
    if (requester.role !== 'SUPER_ADMIN' && !requesterScope?.congregacao?.ativo) {
      return NextResponse.json({ error: 'Usuário sem congregação ativa' }, { status: 403 });
    }

    const congregacaoId = requester.role === 'SUPER_ADMIN'
      ? (validated.role === 'SUPER_ADMIN' ? null : validated.congregacaoId || null)
      : requesterScope?.congregacao?.id || null;
    if (requester.role === 'SUPER_ADMIN' && validated.role !== 'SUPER_ADMIN' && !congregacaoId) {
      return NextResponse.json({ error: 'Selecione uma congregação para o usuário' }, { status: 400 });
    }
    if (requester.role !== 'SUPER_ADMIN' && validated.congregacaoId && validated.congregacaoId !== congregacaoId) {
      return NextResponse.json({ error: 'Não é permitido criar usuário em outra congregação' }, { status: 403 });
    }

    let targetOrganizationIds = validated.organizacoes;
    if (requester.role !== 'SUPER_ADMIN' && requesterScope?.congregacao) {
      targetOrganizationIds = [requesterScope.congregacao.organizacaoId];
    } else if (congregacaoId) {
      const congregation = await prisma.congregacao.findFirst({
        where: { id: congregacaoId, ativo: true },
        select: { organizacaoId: true },
      });
      if (!congregation) return NextResponse.json({ error: 'Congregação inválida' }, { status: 400 });
      targetOrganizationIds = [congregation.organizacaoId];
    }

    for (const orgId of targetOrganizationIds) {
      const canManage = await canManageOrganization(requester.id, orgId);
      if (!canManage) {
        return NextResponse.json({ error: 'Você não tem acesso a uma das organizações selecionadas' }, { status: 403 });
      }
    }

    const orgsAreValid = await prisma.organizacao.findMany({
      where: { id: { in: targetOrganizationIds }, ativo: true },
    });
    if (orgsAreValid.length !== targetOrganizationIds.length) {
      return NextResponse.json({ error: 'Uma ou mais organizações inválidas' }, { status: 400 });
    }

    const passwordHash = await bcrypt.hash(validated.password, 10);

    const result = await prisma.$transaction(async (tx) => {
      const newUser = await tx.user.create({
        data: {
          name: validated.name,
          email: validated.email,
          telefone: validated.telefone || null,
          passwordHash,
          role: validated.role as Role,
          perfilId: validated.perfilId || null,
          congregacaoId,
          ativo: validated.ativo !== undefined ? validated.ativo : true,
        },
      });

      for (const orgId of targetOrganizationIds) {
        await tx.usuarioOrganizacao.create({
          data: { userId: newUser.id, organizacaoId: orgId },
        });
      }

      if (validated.permissoes) {
        const allPerms = await tx.permissao.findMany();
        for (const [permKey, concedida] of Object.entries(validated.permissoes)) {
          const [modulo, acao] = permKey.split(':');
          const perm = allPerms.find(p => p.modulo.toLowerCase() === modulo && p.acao === acao);
          if (perm) {
            await tx.usuarioPermissao.create({
              data: { userId: newUser.id, permissaoId: perm.id, concedida },
            });
          }
        }
      }

      await tx.auditLog.create({
        data: {
          userId: requester.id,
          acao: 'CRIAR_USUARIO',
          entidade: 'User',
          entidadeId: newUser.id,
          organizacaoId: targetOrganizationIds[0] || null,
          congregacaoId,
          detalhes: { nome: newUser.name, email: newUser.email, role: newUser.role, congregacaoId },
        },
      });

      return newUser;
    });

    const { passwordHash: _, ...safeUser } = result;
    return NextResponse.json(safeUser, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.name === 'ZodError') {
      const issues: { message?: string }[] = JSON.parse(error.message);
      const msg = issues.map((i) => i.message).join('; ');
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    if (error instanceof Error) {
      if (error.message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
      if (error.message === 'FORBIDDEN') return NextResponse.json({ error: 'Acesso negado' }, { status: 403 });
      if (error.message === ORG_FORBIDDEN) return orgForbiddenResponse();
    }
    return NextResponse.json({ error: 'Erro ao criar usuário' }, { status: 500 });
  }
}
