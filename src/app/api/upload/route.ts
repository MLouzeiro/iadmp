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

    if (!arquivo || !(arquivo instanceof File)) {
      return NextResponse.json({ error: 'Nenhum arquivo enviado.' }, { status: 400 });
    }
    // Para usuários comuns, a organização vem do vínculo carregado no servidor;
    // o campo enviado pelo navegador é usado somente pelo MASTER.
    const scope = await resolveOrgScope(user, user.role === 'SUPER_ADMIN' ? organizacaoSolicitada : undefined);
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
    });

    if (!resultado.ok) {
      const status =
        resultado.codigo === 'SEM_ESPACO' ? 507 :
        resultado.codigo === 'TIPO_INVALIDO' || resultado.codigo === 'GRANDE_DEMAIS' ? 400 :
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
    if ((e as Error).message === ORG_FORBIDDEN) return NextResponse.json({ error: 'Sem permissão para esta organização.' }, { status: 403 });
    if ((e as Error).message === ORG_REQUIRED) return NextResponse.json({ error: 'Selecione uma organização.' }, { status: 400 });
    return NextResponse.json({ error: `Erro no upload: ${(e as Error).message}` }, { status: 500 });
  }
}
