'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { LiderCard } from '@/components/public/portal/PortalCards';
import { useLiderancas } from '@/components/public/portal/PortalLiderancaPage';
import ui from '@/components/public/portal/portal-ui.module.css';

export default function PortalLiderancaList({ limit = 4, slug }: { limit?: number; slug?: string }) {
  const lideres = useLiderancas(slug);
  const lista = useMemo(() => (lideres || []).slice(0, limit), [lideres, limit]);

  if (!lideres || lista.length === 0) return null;

  return (
    <section className={ui.section}>
      <div className={ui.container}>
        <div className={ui.sectionHead}>
          <div>
            <span className={ui.kicker}>Liderança</span>
            <h2 className={ui.sectionTitle}>Quem nos pastoreia</h2>
            <p className={ui.sectionSub}>
              Líderes dedicados a servir, ensinar e cuidar do rebanho.
            </p>
          </div>
          <Link href="/lideranca" className={`${ui.btn} ${ui.btnGhost} ${ui.btnSm}`}>
            Ver toda a liderança
            <ArrowRight aria-hidden="true" />
          </Link>
        </div>
        <div className={ui.grid4}>
          {lista.map((lider) => (
            <LiderCard key={lider.id} lider={lider} />
          ))}
        </div>
      </div>
    </section>
  );
}
