'use client';

import { useEffect, useState } from 'react';
import { fetchJson } from '@/components/public/portal/portal-fetch';
import type { ChurchInfoResponse } from '@/components/public/portal/portal-types';
import ui from '@/components/public/portal/portal-ui.module.css';

interface Pilar {
  titulo: string;
  descricao: string;
  detalhes?: string;
}

export default function PortalPilares() {
  const [pilares, setPilares] = useState<Pilar[] | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchJson<ChurchInfoResponse>('/api/public/church-info', controller.signal)
      .then((data) => {
        const itens = data?.paginaPublica?.secaoPilares?.itens || null;
        if (data?.paginaPublica?.secaoPilares?.exibir !== false && itens?.length) {
          setPilares(itens);
        } else {
          setPilares(null);
        }
      })
      .catch(() => setPilares(null));
    return () => controller.abort();
  }, []);

  if (!pilares) return null;

  return (
    <section className={`${ui.section} ${ui.sectionAlt}`}>
      <div className={ui.container}>
        <div className={ui.sectionHead}>
          <div>
            <span className={ui.kicker}>Pilares</span>
            <h2 className={ui.sectionTitle}>O que nos sustenta</h2>
            <p className={ui.sectionSub}>Nossos compromissos como igreja local.</p>
          </div>
        </div>
        <div className={ui.grid3}>
          {pilares.map((pilar) => (
            <div key={pilar.titulo} className={ui.pilarCard}>
              <h3 className={ui.pilarTitle}>{pilar.titulo}</h3>
              <p className={ui.pilarDesc}>{pilar.descricao}</p>
              {pilar.detalhes && <p className={ui.pilarDet}>{pilar.detalhes}</p>}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
