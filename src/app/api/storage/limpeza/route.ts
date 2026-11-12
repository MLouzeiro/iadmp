import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth-helpers';
import { listarCandidatosLimpeza } from '@/lib/storage';

// GET /api/storage/limpeza — lista candidatos a limpeza (diagnóstico)
export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth();
    if (user.role !== 'SUPER_ADMIN') {
      return NextResponse.json({ error: 'A ferramenta de limpeza exibe inventário compartilhado e é exclusiva do MASTER.' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const organizacaoIdParam = searchParams.get('organizacaoId');
    const limite = Math.min(parseInt(searchParams.get('limite') || '50', 10) || 50, 200);

    let escopoOrg: string | undefined;
    if (organizacaoIdParam) escopoOrg = organizacaoIdParam;

    const candidatos = await listarCandidatosLimpeza(escopoOrg, limite);
    return NextResponse.json({ candidatos });
  } catch (e) {
    return NextResponse.json({ error: `Erro ao listar candidatos: ${(e as Error).message}` }, { status: 500 });
  }
}
