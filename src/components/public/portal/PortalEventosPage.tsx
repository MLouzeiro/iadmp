'use client';

import { useEffect, useMemo, useState } from 'react';
import { Mail } from 'lucide-react';
import { EventoCard } from '@/components/public/portal/PortalCards';
import { fetchJson } from '@/components/public/portal/portal-fetch';
import type { EventoPublico } from '@/components/public/portal/portal-types';
import ui from '@/components/public/portal/portal-ui.module.css';

export default function PortalEventosPage({ slug }: { slug?: string }) {
  const [eventos, setEventos] = useState<EventoPublico[] | null>(null);
  const [filtro, setFiltro] = useState('Todos');

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ limit: '24' });
    if (slug) params.set('slug', slug);
    else params.set('escopo', 'geral');

    fetchJson<{ eventos: EventoPublico[] }>(`/api/public/eventos?${params}`, controller.signal)
      .then((data) => setEventos(data?.eventos || []))
      .catch(() => setEventos([]));

    return () => controller.abort();
  }, [slug]);

  const temas = useMemo(() => {
    const unicos = Array.from(
      new Set((eventos || []).map((evento) => evento.tema?.trim()).filter(Boolean) as string[])
    );
    return ['Todos', ...unicos];
  }, [eventos]);

  const lista = useMemo(() => {
    if (!eventos) return [];
    if (filtro === 'Todos') return eventos;
    return eventos.filter((evento) => evento.tema?.trim() === filtro);
  }, [eventos, filtro]);

  return (
    <section className={ui.section}>
      <div className={ui.container}>
        {eventos === null ? (
          <div className={ui.empty}>Carregando programações...</div>
        ) : (
          <>
            <div className={`${ui.between} ${ui.wrap}`} style={{ marginBottom: 22 }}>
              {temas.length > 1 && (
                <div className={ui.chips}>
                  {temas.map((tema) => (
                    <button
                      key={tema}
                      type="button"
                      className={`${ui.chip} ${filtro === tema ? ui.chipOn : ''}`}
                      onClick={() => setFiltro(tema)}
                    >
                      {tema}
                    </button>
                  ))}
                </div>
              )}
              <span className={ui.countText}>
                {lista.length} {lista.length === 1 ? 'programação' : 'programações'}
              </span>
            </div>

            {lista.length > 0 ? (
              <div className={ui.grid3}>
                {lista.map((evento) => (
                  <EventoCard key={evento.id} evento={evento} />
                ))}
              </div>
            ) : (
              <div className={ui.empty}>
                {filtro === 'Todos'
                  ? slug
                    ? 'Nenhuma programação publicada no momento.'
                    : 'Em breve novas programações.'
                  : 'Nenhuma programação nesse tema no momento.'}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}

export function EventosCtaBand() {
  return (
    <section className={ui.ctaBand}>
      <div className={`${ui.container} ${ui.ctaInner}`}>
        <div>
          <h2 className={ui.ctaTitle}>Não encontrou o que procura?</h2>
          <p className={ui.ctaText}>Fale com a secretaria da igreja e tire suas dúvidas.</p>
        </div>
        <div className={ui.ctaActions}>
          <a href="/contato" className={`${ui.btn} ${ui.btnGhost}`}>
            <Mail aria-hidden="true" />
            Falar com a secretaria
          </a>
        </div>
      </div>
    </section>
  );
}
