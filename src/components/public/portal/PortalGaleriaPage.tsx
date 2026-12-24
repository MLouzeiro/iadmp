'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Camera } from 'lucide-react';
import Lightbox from '@/components/ui/Lightbox';
import { fetchJson } from '@/components/public/portal/portal-fetch';
import type { GaleriaItemPublico } from '@/components/public/portal/portal-types';
import ui from '@/components/public/portal/portal-ui.module.css';
import cardStyles from '@/components/public/portal/PortalCards.module.css';

export default function PortalGaleriaPage({ slug }: { slug?: string }) {
  const [itens, setItens] = useState<GaleriaItemPublico[] | null>(null);
  const [aberto, setAberto] = useState<number | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ limit: '60' });
    if (slug) params.set('slug', slug);

    fetchJson<{ imagens: GaleriaItemPublico[] }>(`/api/public/galeria?${params}`, controller.signal)
      .then((data) => setItens(data?.imagens || []))
      .catch(() => setItens([]));

    return () => controller.abort();
  }, [slug]);

  if (itens === null) {
    return (
      <section className={ui.section}>
        <div className={ui.container}>
          <div className={ui.empty}>Carregando galeria...</div>
        </div>
      </section>
    );
  }

  return (
    <>
      <section className={ui.section}>
        <div className={ui.container}>
          {itens.length > 0 ? (
            <>
              <div style={{ marginBottom: 22 }}>
                <span className={ui.countText}>{itens.length} fotos</span>
              </div>
              <div className={ui.grid4}>
                {itens.map((item, index) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`${cardStyles.albumTile} ${ui.tileBtn}`}
                    onClick={() => setAberto(index)}
                    aria-label={`Ampliar foto: ${item.titulo || 'momento'}`}
                  >
                    <img src={item.url} alt={item.titulo || 'Foto da igreja'} loading="lazy" />
                    {item.titulo && <span className={cardStyles.albumCap}>{item.titulo}</span>}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div className={ui.empty}>Nenhuma foto publicada no momento.</div>
          )}
        </div>
      </section>

      {itens.length > 0 && (
        <section className={ui.ctaBand}>
          <div className={`${ui.container} ${ui.ctaInner}`}>
            <div>
              <h2 className={ui.ctaTitle}>Faça parte desses momentos</h2>
              <p className={ui.ctaText}>Acompanhe a programação e participe dos próximos encontros.</p>
            </div>
            <div className={ui.ctaActions}>
              <Link href="/eventos" className={`${ui.btn} ${ui.btnPrimary}`}>
                <Camera aria-hidden="true" />
                Ver programação
              </Link>
            </div>
          </div>
        </section>
      )}

      <Lightbox
        open={aberto !== null}
        title={aberto !== null ? itens[aberto]?.titulo || 'Foto da igreja' : undefined}
        onClose={() => setAberto(null)}
      >
        {aberto !== null && (
          <img
            src={itens[aberto]?.url}
            alt={itens[aberto]?.titulo || 'Foto da igreja'}
            style={{ display: 'block', maxWidth: '100%', maxHeight: '80vh', borderRadius: 8 }}
          />
        )}
      </Lightbox>
    </>
  );
}
