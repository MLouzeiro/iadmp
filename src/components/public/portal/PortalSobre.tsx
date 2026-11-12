'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CalendarDays } from 'lucide-react';
import { LiderCard } from '@/components/public/portal/PortalCards';
import { fetchJson } from '@/components/public/portal/portal-fetch';
import type { HeroStats, LiderPublico } from '@/components/public/portal/portal-types';
import ui from '@/components/public/portal/portal-ui.module.css';
import s from '@/components/public/portal/PortalSobre.module.css';
import {
  SOBRE_HISTORIA,
  SOBRE_MARCOS,
  SOBRE_PILARES,
} from '@/data/sobre-content';

const HUES = [38, 200, 160, 330];

function extrairLista(d: unknown): LiderPublico[] {
  if (Array.isArray(d)) return d as LiderPublico[];
  const o = (d || {}) as Record<string, unknown>;
  const lista = o.lideranca ?? o.lideres ?? o.items;
  return Array.isArray(lista) ? (lista as LiderPublico[]) : [];
}

export default function PortalSobre() {
  const [stats, setStats] = useState<HeroStats | null>(null);
  const [lideres, setLideres] = useState<LiderPublico[]>([]);

  useEffect(() => {
    const c = new AbortController();
    fetchJson<HeroStats & { stats?: HeroStats }>('/api/public/hero-stats', c.signal).then((d) =>
      setStats(d ? d.stats ?? d : null)
    );
    fetchJson<unknown>('/api/public/lideranca', c.signal).then((d) =>
      setLideres(extrairLista(d).slice(0, 4))
    );
    return () => c.abort();
  }, []);

  const numeros = [
    { v: stats?.anosHistoria, l: 'anos de história', on: stats?.exibir?.anosHistoria },
    { v: stats?.congregacoes, l: 'congregações', on: stats?.exibir?.congregacoes },
    { v: stats?.ministerios, l: 'ministérios', on: stats?.exibir?.ministerios },
  ].filter((n) => n.v && n.on !== false);

  return (
    <>
      <section className={ui.section}>
        <div className={ui.container}>
          <div className={s.storyGrid}>
            <div className={s.storyText}>
              <span className={ui.kicker}>Nossa história</span>
              <h2 className={ui.sectionTitle}>{SOBRE_HISTORIA.titulo}</h2>
              {SOBRE_HISTORIA.paragrafos.map((p) => (
                <p key={p}>{p}</p>
              ))}
              {numeros.length > 0 && (
                <div className={s.statCards}>
                  {numeros.map((n) => (
                    <div key={n.l} className={s.statCard}>
                      <strong>{n.v}</strong>
                      <span>{n.l}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className={s.imgGrid}>
              {SOBRE_HISTORIA.blocos.map((nome, i) => (
                <div
                  key={nome}
                  className={s.imgTile}
                  style={{ ['--h' as string]: HUES[i] }}
                >
                  <span>{nome}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className={`${ui.section} ${ui.sectionAlt}`}>
        <div className={ui.container}>
          <div className={ui.sectionHead}>
            <div>
              <span className={ui.kicker}>Nossos pilares</span>
              <h2 className={ui.sectionTitle}>Missão, visão e valores</h2>
              <p className={ui.sectionSub}>O que nos move todos os dias.</p>
            </div>
          </div>
          <div className={ui.grid3}>
            {SOBRE_PILARES.map(({ icon: Icon, titulo, texto }) => (
              <div key={titulo} className={s.pillarCard}>
                <span className={s.pillarIcon}>
                  <Icon aria-hidden="true" />
                </span>
                <h3>{titulo}</h3>
                <p>{texto}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {SOBRE_MARCOS.length > 0 && (
        <section className={ui.section}>
          <div className={ui.container}>
            <div className={ui.sectionHead}>
              <div>
                <span className={ui.kicker}>Linha do tempo</span>
                <h2 className={ui.sectionTitle}>Marcos da nossa caminhada</h2>
              </div>
            </div>
            <div className={s.timeline}>
              {SOBRE_MARCOS.map((m) => (
                <div key={m.ano} className={s.tlItem}>
                  <strong>
                    {m.ano} — {m.titulo}
                  </strong>
                  <span>{m.texto}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {lideres.length > 0 && (
        <section className={`${ui.section} ${ui.sectionAlt}`}>
          <div className={ui.container}>
            <div className={ui.sectionHead}>
              <div>
                <span className={ui.kicker}>Liderança</span>
                <h2 className={ui.sectionTitle}>Pastores e líderes</h2>
              </div>
              <Link href="/lideranca" className={`${ui.btn} ${ui.btnGhost} ${ui.btnSm}`}>
                Conhecer liderança
                <ArrowRight aria-hidden="true" />
              </Link>
            </div>
            <div className={ui.grid4}>
              {lideres.map((l) => (
                <LiderCard key={l.id} lider={l} />
              ))}
            </div>
          </div>
        </section>
      )}

      <section className={ui.ctaBand}>
        <div className={`${ui.container} ${ui.ctaInner}`}>
          <div>
            <h2 className={ui.ctaTitle}>Quer conhecer a igreja?</h2>
            <p className={ui.ctaText}>
              Estamos de portas abertas para receber você e sua família.
            </p>
          </div>
          <div className={ui.ctaActions}>
            <Link href="/contato" className={`${ui.btn} ${ui.btnPrimary}`}>
              <CalendarDays aria-hidden="true" />
              Agendar uma visita
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}