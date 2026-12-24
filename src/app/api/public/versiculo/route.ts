import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { resolvePublicOrganizacaoId } from '@/lib/tenant';
import { DIA_MS, janelaDiariaFortaleza } from '@/lib/versiculos';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const slug = searchParams.get('slug');
    const organizacaoId = searchParams.get('organizacaoId');

    const orgId = await resolvePublicOrganizacaoId({ slug, organizacaoId });
    const agora = new Date();
    const { slot: currentSlot, inicio, proximoEm } = janelaDiariaFortaleza(agora);
    const proximoEmISO = proximoEm.toISOString();

    if (!orgId) {
      return NextResponse.json({
        versiculo: null,
        proximoEm: proximoEmISO,
        slot: currentSlot,
      });
    }

    const versiculosAtivos = await prisma.versiculoDiario.findMany({
      where: { organizacaoId: orgId, ativo: true },
      select: { id: true },
    });

    if (versiculosAtivos.length === 0) {
      return NextResponse.json({
        versiculo: null,
        proximoEm: proximoEmISO,
        slot: currentSlot,
      });
    }

    const historicoHoje = await prisma.versiculoHistorico.findFirst({
      where: {
        slot: currentSlot,
        versiculo: { organizacaoId: orgId, ativo: true },
      },
      select: {
        versiculo: {
          select: { id: true, referencia: true, versiculo: true, reflexao: true },
        },
      },
    });

    let versiculoSelecionado = historicoHoje?.versiculo ?? null;

    if (!versiculoSelecionado) {
      const historicoRecente = await prisma.versiculoHistorico.findMany({
        where: {
          exibidoEm: { gte: new Date(inicio.getTime() - 6 * DIA_MS) },
          versiculo: { organizacaoId: orgId },
        },
        select: { versiculoId: true },
      });

      const idsRecentes = new Set(historicoRecente.map(h => h.versiculoId));

      versiculoSelecionado = await prisma.versiculoDiario.findFirst({
        where: {
          organizacaoId: orgId,
          ativo: true,
          id: { notIn: Array.from(idsRecentes) },
        },
        orderBy: { createdAt: 'asc' },
      });

      if (!versiculoSelecionado) {
        versiculoSelecionado = await prisma.versiculoDiario.findFirst({
          where: { organizacaoId: orgId, ativo: true },
          orderBy: { createdAt: 'asc' },
        });
      }

      if (!versiculoSelecionado) {
        return NextResponse.json({
          versiculo: null,
          proximoEm: proximoEmISO,
          slot: currentSlot,
        });
      }

      await prisma.versiculoHistorico.upsert({
        where: {
          versiculoId_slot: { versiculoId: versiculoSelecionado.id, slot: currentSlot },
        },
        update: {},
        create: {
          versiculoId: versiculoSelecionado.id,
          slot: currentSlot,
        },
      });
    }

    return NextResponse.json({
      versiculo: {
        id: versiculoSelecionado.id,
        referencia: versiculoSelecionado.referencia,
        versiculo: versiculoSelecionado.versiculo,
        reflexao: versiculoSelecionado.reflexao,
      },
      proximoEm: proximoEmISO,
      slot: currentSlot,
    });
  } catch (error) {
    console.error('GET /api/public/versiculo error:', error);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}
