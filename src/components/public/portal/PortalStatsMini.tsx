'use client';

import { useEffect, useState } from 'react';
import { fetchJson, formatarNumero } from '@/components/public/portal/portal-fetch';
import type { HeroStats } from '@/components/public/portal/portal-types';
import ui from '@/components/public/portal/portal-ui.module.css';

export default function PortalStatsMini() {
  const [stats, setStats] = useState<HeroStats | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchJson<HeroStats>('/api/public/hero-stats', controller.signal)
      .then((data) => setStats(data))
      .catch(() => setStats(null));
    return () => controller.abort();
  }, []);

  if (!stats?.exibir) return null;

  const itens: { valor?: number; rotulo: string; exibir?: boolean }[] = [
    { valor: stats.membros, rotulo: 'Membros', exibir: stats.exibir.membros },
    { valor: stats.congregacoes, rotulo: 'Congregações', exibir: stats.exibir.congregacoes },
    { valor: stats.lideres, rotulo: 'Líderes', exibir: stats.exibir.lideres },
    { valor: stats.ministerios, rotulo: 'Ministérios', exibir: stats.exibir.ministerios },
    { valor: stats.anosHistoria, rotulo: 'Anos de história', exibir: stats.exibir.anosHistoria },
  ];

  const visiveis = itens.filter((item) => item.exibir && item.valor && item.valor > 0).slice(0, 3);
  if (visiveis.length === 0) return null;

  return (
    <div className={ui.grid3} style={{ marginTop: 28 }}>
      {visiveis.map((item) => (
        <div key={item.rotulo} className={ui.infoCard}>
          <div>
            <strong className={ui.statValue}>{formatarNumero(item.valor!)}</strong>
            <p className={ui.statLabel}>{item.rotulo}</p>
          </div>
        </div>
      ))}
    </div>
  );
}
