'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Calendar, MessageSquareText, Play, User } from 'lucide-react';
import { SermaoCard } from '@/components/public/portal/PortalCards';
import { fetchJson } from '@/components/public/portal/portal-fetch';
import type { FooterInfo, PregacaoPublica } from '@/components/public/portal/portal-types';
import { formatarDataCurta } from '@/lib/datas';
import ui from '@/components/public/portal/portal-ui.module.css';

function IconeYoutube() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
    </svg>
  );
}

function referencia(pregacao: PregacaoPublica) {
  if (!pregacao.referenciaLivro) return null;
  const fim =
    pregacao.referenciaVersFim && pregacao.referenciaVersFim !== pregacao.referenciaVersIni
      ? `-${pregacao.referenciaVersFim}`
      : '';
  return `${pregacao.referenciaLivro} ${pregacao.referenciaCapitulo || ''}:${pregacao.referenciaVersIni || ''}${fim}`;
}

export default function PortalPregacoesPage({ slug }: { slug?: string }) {
  const [pregacoes, setPregacoes] = useState<PregacaoPublica[] | null>(null);
  const [youtube, setYoutube] = useState<string | null>(null);
  const [filtro, setFiltro] = useState('Todos');

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ limit: '50' });
    if (slug) params.set('slug', slug);

    fetchJson<{ pregacoes: PregacaoPublica[] }>(`/api/public/pregacoes?${params}`, controller.signal)
      .then((data) => setPregacoes(data?.pregacoes || []))
      .catch(() => setPregacoes([]));

    fetchJson<FooterInfo>('/api/public/footer-info', controller.signal)
      .then((info) => setYoutube(info?.rodapeYoutube || null))
      .catch(() => setYoutube(null));

    return () => controller.abort();
  }, [slug]);

  const temas = useMemo(() => {
    const unicos = Array.from(
      new Set((pregacoes || []).map((p) => p.tema?.trim()).filter(Boolean) as string[])
    );
    return ['Todos', ...unicos];
  }, [pregacoes]);

  const lista = useMemo(() => {
    if (!pregacoes) return [];
    if (filtro === 'Todos') return pregacoes;
    return pregacoes.filter((p) => p.tema?.trim() === filtro);
  }, [pregacoes, filtro]);

  const destaque = useMemo(
    () => lista.find((p) => p.destaque) || lista[0] || null,
    [lista]
  );

  if (pregacoes === null) {
    return (
      <section className={ui.section}>
        <div className={ui.container}>
          <div className={ui.empty}>Carregando pregações...</div>
        </div>
      </section>
    );
  }

  return (
    <>
      <section className={ui.section}>
        <div className={ui.container}>
          {destaque && (
            <div className={ui.panel} style={{ marginBottom: 40 }}>
              <div className={ui.featureGrid}>
                <div className={ui.featureCover}>
                  {destaque.capaUrl ? (
                    <img src={destaque.capaUrl} alt="" />
                  ) : null}
                  {destaque.videoUrl && (
                    <a
                      href={destaque.videoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={ui.playBtn}
                      aria-label={`Assistir ${destaque.titulo}`}
                    >
                      <Play aria-hidden="true" />
                    </a>
                  )}
                </div>
                <div className={ui.featureBody}>
                  <div className={ui.chips}>
                    <span className={ui.badge}>Em destaque</span>
                    {destaque.tema && <span className={ui.badge}>{destaque.tema}</span>}
                  </div>
                  <h2 className={ui.featureTitle}>{destaque.titulo}</h2>
                  {destaque.descricao && <p className={ui.featureResumo}>{destaque.descricao}</p>}
                  <div className={ui.featureMeta}>
                    {destaque.pregadorNome && (
                      <span>
                        <User aria-hidden="true" />
                        {destaque.pregadorNome}
                      </span>
                    )}
                    {destaque.data && (
                      <span>
                        <Calendar aria-hidden="true" />
                        {formatarDataCurta(destaque.data)}
                      </span>
                    )}
                    {referencia(destaque) && (
                      <span>
                        <MessageSquareText aria-hidden="true" />
                        {referencia(destaque)}
                      </span>
                    )}
                  </div>
                  <div className={ui.featureActions}>
                    {destaque.videoUrl ? (
                      <a
                        href={destaque.videoUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`${ui.btn} ${ui.btnPrimary}`}
                      >
                        <Play aria-hidden="true" />
                        Assistir agora
                      </a>
                    ) : null}
                    {destaque.slug && (
                      <Link href={`/pregacoes/${destaque.slug}`} className={`${ui.btn} ${ui.btnGhost}`}>
                        Ver detalhes
                      </Link>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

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
              {lista.length} {lista.length === 1 ? 'pregação' : 'pregações'}
            </span>
          </div>

          {lista.length > 0 ? (
            <div className={ui.grid3}>
              {lista.map((pregacao) => (
                <SermaoCard key={pregacao.id} pregacao={pregacao} />
              ))}
            </div>
          ) : (
            <div className={ui.empty}>
              {filtro === 'Todos'
                ? 'Nenhuma pregação publicada no momento.'
                : 'Nenhuma pregação nesse tema no momento.'}
            </div>
          )}
        </div>
      </section>

      <section className={ui.ctaBand}>
        <div className={`${ui.container} ${ui.ctaInner}`}>
          <div>
            <h2 className={ui.ctaTitle}>Leve a Palavra com você</h2>
            <p className={ui.ctaText}>Assista às pregações completas no canal da igreja.</p>
          </div>
          <div className={ui.ctaActions}>
            {youtube && (
              <a href={youtube} target="_blank" rel="noopener noreferrer" className={`${ui.btn} ${ui.btnPrimary}`}>
                <IconeYoutube />
                Canal no YouTube
              </a>
            )}
            <Link href="/contato" className={`${ui.btn} ${ui.btnGhost}`}>
              Falar com a igreja
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
