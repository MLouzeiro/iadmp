import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { FUSO_IGREJA } from '@/lib/aniversariantes';

function dataLocal(agora: Date) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: FUSO_IGREJA, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(agora);
  const get = (key: string) => parts.find((part) => part.type === key)?.value || '';
  return { iso: `${get('year')}-${get('month')}-${get('day')}`, hora: `${get('hour')}:${get('minute')}` };
}

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
  }

  const agora = new Date();
  const local = dataLocal(agora);
  const configs = await prisma.configuracaoAniversariantes.findMany({
    where: { lembretesAtivos: true },
    include: { congregacao: { select: { nome: true } } },
  });
  let avisosCriados = 0;
  for (const config of configs) {
    if (config.horarioLembrete !== local.hora || (config.ultimoAvisoEm && dataLocal(config.ultimoAvisoEm).iso === local.iso)) continue;
    const [ano, mes, dia] = local.iso.split('-').map(Number);
    const nascidos = await prisma.membro.findMany({
      where: { organizacaoId: config.organizacaoId, congregacaoId: config.congregacaoId, status: 'ATIVO', dataNascimento: { not: null } },
      select: { nome: true, dataNascimento: true },
    });
    const hoje = nascidos.filter((membro) => {
      const nascimento = membro.dataNascimento!.toISOString().slice(5, 10);
      const aniversario = nascimento === '02-29' && new Date(Date.UTC(ano, 1, 29)).getUTCDate() !== 29 ? '02-28' : nascimento;
      return aniversario === `${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
    });
    if (!hoje.length) {
      await prisma.configuracaoAniversariantes.update({ where: { congregacaoId: config.congregacaoId }, data: { ultimoAvisoEm: agora } });
      continue;
    }
    await prisma.aviso.create({
      data: {
        organizacaoId: config.organizacaoId,
        congregacaoId: config.congregacaoId,
        titulo: 'Aniversariantes de hoje',
        descricao: `Liderança da ${config.congregacao.nome}: ${hoje.map((membro) => membro.nome).join(', ')}.`,
        categoria: 'ANIVERSARIO',
        comecaEm: agora,
        situacaoAviso: 'ATIVO',
        publicoAlvo: 'LIDERANCA',
        publicarSite: false,
        mostrarPainel: true,
      },
    });
    await prisma.configuracaoAniversariantes.update({ where: { congregacaoId: config.congregacaoId }, data: { ultimoAvisoEm: agora } });
    avisosCriados += 1;
  }
  return NextResponse.json({ avisosCriados });
}
