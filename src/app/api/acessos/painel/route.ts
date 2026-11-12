import { NextResponse } from 'next/server';
import { requireAuth, hasPermission } from '@/lib/auth-helpers';

export async function GET() {
  try {
    const user = await requireAuth();
    const [batismos, aniversariantes] = await Promise.all([
      hasPermission(user.id, 'batismos', 'visualizar'),
      hasPermission(user.id, 'aniversariantes', 'visualizar'),
    ]);
    return NextResponse.json({ batismos, aniversariantes });
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    }
    return NextResponse.json({ error: 'Erro ao consultar acessos' }, { status: 500 });
  }
}
