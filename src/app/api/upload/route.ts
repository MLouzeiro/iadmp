import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth-helpers';
import { uploadArquivo } from '@/lib/storage';
import { writeAudit } from '@/lib/audit';
import { ORG_FORBIDDEN, ORG_REQUIRED, resolveOrgScope, resolveTargetOrgId } from '@/lib/tenant';

export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth();

    const formData = await request.formData();
    const arquivo = formData.get('arquivo');
    const organizacaoSolicitada = formData.get('organizacaoId') as string | null;
    const pasta = (formData.get('pasta') as string) || 'geral';
    const entityTipo = formData.get('entityTipo') as string | null;
    const entityId = formData.get('entityId') as string | null;
    const oldUrl = (formData.get('oldUrl') as string | null) || null;

    if (!arquivo || !(arquivo instanceof File)) {
      return NextResponse.json({ error: 'Nenhum arquivo enviado.' }, { status: 400 });
    }
    // O campo organizacaoId do navegador é sempre VALIDADO contra o escopo da sessão:
    // - não-MASTER fora do escopo → ORG_FORBIDDEN (403);
    // - MASTER pode escolher qualquer organização (resolvida no servidor).
    const scope = await resolveOrgScope(user, organizacaoSolicitada);
    const organizacaoId = user.role === 'SUPER_ADMIN'
      ? await resolveTargetOrgId(user, organizacaoSolicitada)
      : scope.requestedOrgId;
    if (!organizacaoId) return NextResponse.json({ error: 'organizacaoId é obrigatório.' }, { status: 400 });

    const resultado = await uploadArquivo({
      organizacaoId,
      arquivo,
      pasta,
      entityTipo: entityTipo || undefined,
      entityId: entityId || undefined,
      uploadedById: user.id,
      oldUrl,
    });

    if (!resultado.ok) {
      const status =
        resultado.codigo === 'SEM_ESPACO' ? 507 :
        resultado.codigo === 'TIPO_INVALIDO' || resultado.codigo === 'GRANDE_DEMAIS' || resultado.codigo === 'DIMENSOES_INVALIDAS' ? 400 :
        resultado.codigo === 'NAO_CONFIGURADO' ? 503 : 500;
      return NextResponse.json({ error: resultado.erro, codigo: resultado.codigo }, { status });
    }

    await writeAudit({
      userId: user.id,
      organizacaoId,
      acao: 'UPLOAD_ARQUIVO',
      entidade: 'StoredFile',
      entidadeId: resultado.path || '',
      depois: { path: resultado.path, sizeBytes: resultado.sizeBytes, pasta },
      req: request,
    });

    return NextResponse.json({
      url: resultado.url,
      path: resultado.path,
      sizeBytes: resultado.sizeBytes,
    }, { status: 201 });
  } catch (e) {
    if ((e as Error).message === 'UNAUTHORIZED') return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if ((e as Error).message === 'FORBIDDEN') return NextResponse.json({ error: 'Acesso negado' }, { status: 403 });
    if ((e as Error).message === ORG_FORBIDDEN) return NextResponse.json({ error: 'Sem permissão para esta organização.' }, { status: 403 });
    if ((e as Error).message === ORG_REQUIRED) return NextResponse.json({ error: 'Selecione uma organização.' }, { status: 400 });
    const msg = (e as Error).message || '';
    if (/fetch failed|ENOTFOUND|getaddrinfo|ECONNREFUSED/i.test(msg)) {
      return NextResponse.json(
        { error: 'Armazenamento indisponível: o servidor de imagens não respondeu. Verifique a configuração do serviço de armazenamento.', codigo: 'NAO_CONFIGURADO' },
        { status: 503 },
      );
    }
    return NextResponse.json({ error: 'Erro interno no upload. Tente novamente em instantes.' }, { status: 500 });
  }
}
