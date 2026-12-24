'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Heart } from 'lucide-react';
import { CongregacaoCard, LiderCard } from '@/components/public/portal/PortalCards';
import { fetchJson } from '@/components/public/portal/portal-fetch';
import type { CongregacaoPublica, LiderPublico } from '@/components/public/portal/portal-types';
import ui from '@/components/public/portal/portal-ui.module.css';

interface LiderancaApiItem {
  id: string;
  nome: string;
  cargo: string | null;
  foto: string | null;
  congregacao: { id: string; nome: string } | null;
}

function mapearLider(lider: LiderancaApiItem): LiderPublico {
  return {
    id: lider.id,
    nome: lider.nome,
    cargo: lider.cargo,
    fotoUrl: lider.foto,
    congregacao: lider.congregacao?.nome || null,
  };
}

export function useLiderancas(slug?: string) {
  const [lideres, setLideres] = useState<LiderPublico[] | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ limit: '60' });
    if (slug) params.set('slug', slug);

    fetchJson<{ lideres: LiderancaApiItem[] }>(`/api/public/lideranca?${params}`, controller.signal)
      .then((data) => setLideres((data?.lideres || []).map(mapearLider)))
      .catch(() => setLideres([]));

    return () => controller.abort();
  }, [slug]);

  return lideres;
}

export default function PortalLiderancaPage({ slug }: { slug?: string }) {
  const lideres = useLiderancas(slug);
  const [congregacoes, setCongregacoes] = useState<CongregacaoPublica[]>([]);
  const [filtro, setFiltro] = useState('Todos');

  useEffect(() => {
    const controller = new AbortController();

    fetchJson<{ organizacoes: CongregacaoPublica[] }>('/api/public/congregacoes', controller.signal)
      .then((data) => setCongregacoes(data?.organizacoes || []))
      .catch(() => setCongregacoes([]));

    return () => controller.abort();
  }, []);

  const cargos = useMemo(() => {
    const unicos = Array.from(
      new Set((lideres || []).map((l) => l.cargo?.trim()).filter(Boolean) as string[])
    );
    return ['Todos', ...unicos];
  }, [lideres]);

  if (lideres === null) {
    return (
      <section className={ui.section}>
        <div className={ui.container}>
          <div className={ui.empty}>Carregando liderança...</div>
        </div>
      </section>
    );
  }

  const lista = filtro === 'Todos' ? lideres : lideres.filter((l) => l.cargo?.trim() === filtro);

  return (
    <>
      <section className={ui.section}>
        <div className={ui.container}>
          <div className={`${ui.between} ${ui.wrap}`} style={{ marginBottom: 22 }}>
            {cargos.length > 1 && (
              <div className={ui.chips}>
                {cargos.map((cargo) => (
                  <button
                    key={cargo}
                    type="button"
                    className={`${ui.chip} ${filtro === cargo ? ui.chipOn : ''}`}
                    onClick={() => setFiltro(cargo)}
                  >
                    {cargo}
                  </button>
                ))}
              </div>
            )}
            <span className={ui.countText}>
              {lista.length} {lista.length === 1 ? 'líder' : 'líderes'}
            </span>
          </div>

          {lista.length > 0 ? (
            <div className={ui.grid4}>
              {lista.map((lider) => (
                <LiderCard key={lider.id} lider={lider} />
              ))}
            </div>
          ) : (
            <div className={ui.empty}>
              {filtro === 'Todos'
                ? 'Nenhum líder publicado no momento.'
                : 'Nenhum líder nesse cargo no momento.'}
            </div>
          )}
        </div>
      </section>

      {congregacoes.length > 0 && (
        <section className={`${ui.section} ${ui.sectionAlt}`}>
          <div className={ui.container}>
            <div className={ui.sectionHead}>
              <div>
                <span className={ui.kicker}>Congregações</span>
                <h2 className={ui.sectionTitle}>Onde nos encontramos</h2>
                <p className={ui.sectionSub}>
                  Nossas congregações reunidas em um só corpo, servindo ao Senhor.
                </p>
              </div>
            </div>
            <div className={ui.grid3}>
              {congregacoes.map((congregacao) => (
                <CongregacaoCard key={congregacao.id} congregacao={congregacao} />
              ))}
            </div>
          </div>
        </section>
      )}

      <section className={ui.ctaBand}>
        <div className={`${ui.container} ${ui.ctaInner}`}>
          <div>
            <h2 className={ui.ctaTitle}>Quer servir também?</h2>
            <p className={ui.ctaText}>Há um lugar para você no corpo de Cristo. Fale conosco.</p>
          </div>
          <div className={ui.ctaActions}>
            <Link href="/contato" className={`${ui.btn} ${ui.btnPrimary}`}>
              <Heart aria-hidden="true" />
              Quero servir
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
