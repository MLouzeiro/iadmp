'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Bell,
  BookOpen,
  CalendarDays,
  Heart,
  Images,
  MapPin,
  Phone,
  Sparkles,
  Sun,
} from 'lucide-react';
import { formatarDataCurta, separarDataHora, temHorarioDefinido } from '@/lib/datas';
import type {
  AvisoPublico,
  ChurchInfoResponse,
  CongregacaoPublica,
  EventoPublico,
  GaleriaItemPublico,
  HeroStats,
  HorarioCulto,
  PregacaoPublica,
  ProximoEventoPublico,
  PublicacaoPublica,
  VersiculoPublico,
} from '@/components/public/portal/portal-types';
import {
  AlbumTile,
  AvisoRow,
  CongregacaoCard,
  EventoCard,
  SermaoCard,
} from '@/components/public/portal/PortalCards';
import ui from '@/components/public/portal/portal-ui.module.css';
import styles from '@/app/home.module.css';
import CountdownCard from '@/components/public/CountdownCard';

interface HomeData {
  igreja: ChurchInfoResponse | null;
  versiculo: VersiculoPublico | null;
  eventos: EventoPublico[];
  pregacoes: PregacaoPublica[];
  avisos: AvisoPublico[];
  publicacoes: PublicacaoPublica[];
  congregacoes: CongregacaoPublica[];
  galeria: GaleriaItemPublico[];
  heroStats: HeroStats | null;
  proximo: ProximoEventoPublico | null;
}

const INITIAL_DATA: HomeData = {
  igreja: null,
  versiculo: null,
  eventos: [],
  pregacoes: [],
  avisos: [],
  publicacoes: [],
  congregacoes: [],
  galeria: [],
  heroStats: null,
  proximo: null,
};

async function fetchJson<T>(url: string, signal: AbortSignal): Promise<T | null> {
  try {
    const response = await fetch(url, { signal });
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

function formatarNumero(valor: number) {
  return new Intl.NumberFormat('pt-BR').format(valor);
}

function apenasDigitos(valor: string | null | undefined) {
  return (valor || '').replace(/\D/g, '');
}

const SERVICE_ICONS = [Sun, BookOpen, Heart, Sparkles];

const TIPO_PUBLICACAO_LABELS: Record<string, string> = {
  AVISO: 'Aviso',
  EVENTO: 'Evento',
  COMUNICADO: 'Comunicado',
  ARTIGO: 'Artigo',
};

function formatarPeriodoPublicacao(publicacao: PublicacaoPublica) {
  const inicio = formatarDataCurta(publicacao.dataInicio);
  const fim = formatarDataCurta(publicacao.dataFim);
  if (inicio && fim) return `${inicio} a ${fim}`;
  if (inicio) return `A partir de ${inicio}`;
  if (fim) return `Até ${fim}`;
  return '';
}

function withSlug(url: string, slug?: string) {
  if (!slug) return url;
  return `${url}${url.includes('?') ? '&' : '?'}slug=${encodeURIComponent(slug)}`;
}

export default function PortalHome({ slug }: { slug?: string }) {
  const [data, setData] = useState<HomeData>(INITIAL_DATA);
  const [loading, setLoading] = useState(true);
  const [proximoVersiculoEm, setProximoVersiculoEm] = useState('');

  useEffect(() => {
    const controller = new AbortController();

    Promise.all([
      fetchJson<ChurchInfoResponse>(withSlug('/api/public/church-info', slug), controller.signal),
      fetchJson<{ versiculo: VersiculoPublico | null; proximoEm?: string }>(withSlug('/api/public/versiculo', slug), controller.signal),
      fetchJson<{ eventos: EventoPublico[] }>(withSlug('/api/public/eventos?limit=3', slug), controller.signal),
      fetchJson<{ pregacoes: PregacaoPublica[] }>(withSlug('/api/public/pregacoes?limit=3', slug), controller.signal),
      fetchJson<{ avisos: AvisoPublico[] }>(withSlug('/api/public/avisos?limit=3', slug), controller.signal),
      fetchJson<{ publicacoes: PublicacaoPublica[] }>(withSlug('/api/public/publicacoes?limit=3', slug), controller.signal),
      slug ? Promise.resolve(null) : fetchJson<{ organizacoes: CongregacaoPublica[] }>('/api/public/congregacoes', controller.signal),
      fetchJson<{ imagens: GaleriaItemPublico[] }>(withSlug('/api/public/galeria?limit=4', slug), controller.signal),
      fetchJson<HeroStats>(withSlug('/api/public/hero-stats', slug), controller.signal),
      fetchJson<ProximoEventoPublico>(
        slug ? withSlug('/api/public/proximo-evento', slug) : '/api/public/proximo-evento?escopo=geral',
        controller.signal
      ),
    ])
      .then(([igreja, versiculo, eventos, pregacoes, avisos, publicacoes, congregacoes, galeria, heroStats, proximo]) => {
        setData({
          igreja,
          versiculo: versiculo?.versiculo || null,
          eventos: eventos?.eventos || [],
          pregacoes: pregacoes?.pregacoes || [],
          avisos: avisos?.avisos || [],
          publicacoes: publicacoes?.publicacoes || [],
          congregacoes: congregacoes?.organizacoes || [],
          galeria: galeria?.imagens || [],
          heroStats,
          proximo: proximo || null,
        });
        setProximoVersiculoEm(versiculo?.proximoEm || '');
        setLoading(false);
      })
      .catch(() => {
        setLoading(false);
      });

    return () => controller.abort();
  }, [slug]);

  useEffect(() => {
    if (!proximoVersiculoEm) return;
    const target = new Date(proximoVersiculoEm).getTime();
    if (Number.isNaN(target)) return;

    const timeout = setTimeout(async () => {
      try {
        const response = await fetch(withSlug('/api/public/versiculo', slug), { cache: 'no-store' });
        if (!response.ok) return;
        const payload = (await response.json()) as { versiculo: VersiculoPublico | null; proximoEm?: string };
        setData(prev => ({ ...prev, versiculo: payload.versiculo || null }));
        setProximoVersiculoEm(payload.proximoEm || '');
      } catch {
        return;
      }
    }, Math.max(1000, target - Date.now() + 1000));

    return () => clearTimeout(timeout);
  }, [proximoVersiculoEm, slug]);

  const pageHref = (path: string) => slug ? `/igreja/${slug}${path}` : path;

  if (slug && !loading && !data.igreja?.organizacao) {
    return <section className={ui.section}><div className={ui.container}><div className={ui.empty}>Esta congregação não foi encontrada ou não está disponível.</div></div></section>;
  }

  const config = data.igreja?.configuracoes;
  const paginaPublica = data.igreja?.paginaPublica;
  const horarios: HorarioCulto[] = paginaPublica?.secaoRodapeInfo?.horariosCulto || [];
  const whatsappUrl = apenasDigitos(config?.rodapeWhatsapp)
    ? `https://wa.me/${apenasDigitos(config?.rodapeWhatsapp)}`
    : null;

  const totalCongregacoes = data.congregacoes.length || data.heroStats?.congregacoes || 0;

  const estatisticas = data.heroStats
    ? [
        data.heroStats.exibir?.congregacoes && totalCongregacoes
          ? { valor: totalCongregacoes, rotulo: 'congregações' }
          : null,
        data.heroStats.exibir?.membros && data.heroStats.membros
          ? { valor: data.heroStats.membros, rotulo: 'membros ativos' }
          : null,
        data.heroStats.exibir?.anosHistoria && data.heroStats.anosHistoria
          ? { valor: data.heroStats.anosHistoria, rotulo: 'anos de história' }
          : null,
        data.heroStats.exibir?.ministerios && data.heroStats.ministerios
          ? { valor: data.heroStats.ministerios, rotulo: 'ministérios' }
          : null,
        data.heroStats.exibir?.lideres && data.heroStats.lideres
          ? { valor: data.heroStats.lideres, rotulo: 'líderes' }
          : null,
      ].filter(Boolean) as { valor: number; rotulo: string }[]
    : [];

  const proximoDados = data.proximo;
  const proximoEvento = proximoDados?.evento || null;
  const proximo = proximoEvento
    ? (() => {
        const inicioISO = proximoEvento.dataEvento || proximoEvento.dataInicio || '';
        const { data: dataCivil, hora } = separarDataHora(inicioISO);
        return {
          nome: proximoEvento.nome,
          data: dataCivil,
          hora: temHorarioDefinido(inicioISO) ? hora : null,
          dataContagem: inicioISO,
          fimContagem: proximoEvento.dataFim,
          mostrarContagem: proximoEvento.exibirContagemRegressiva !== false,
          local: proximoEvento.local,
          href: pageHref(`/eventos/${proximoEvento.id}`),
        };
      })()
    : null;

  return (
    <>
      <section className={styles.hero}>
        <span className={styles.heroOrn} aria-hidden="true" />
        <div className={`${ui.container} ${styles.heroGrid}`}>
          <div>
            <span className={ui.kicker}>Bem-vindo à casa do Pai</span>
            <h1 className={styles.heroTitle}>
              {slug && (data.igreja?.organizacao?.nome || config?.nomeIgreja) ? <>{data.igreja?.organizacao?.nome || config?.nomeIgreja},<br /><em>uma família de fé.</em></> : <>Uma igreja, uma família,<br />uma <em>promessa</em>.</>}
            </h1>
            <p className={styles.heroText}>
              {slug && data.igreja?.organizacao?.descricao || 'Uma casa de fé, comunhão e Palavra. Venha viver a presença de Deus com a sua família e encontrar um lugar para servir.'}
            </p>
            <div className={styles.heroActions}>
              <Link href={pageHref('/eventos')} className={`${ui.btn} ${ui.btnPrimary}`}>
                <CalendarDays aria-hidden="true" />
                Ver programações
              </Link>
              <Link href={pageHref('/pregacoes')} className={`${ui.btn} ${ui.btnGhost}`}>
                <BookOpen aria-hidden="true" />
                Assistir pregações
              </Link>
            </div>
            {estatisticas.length > 0 && (
              <div className={styles.heroStats}>
                {estatisticas.map((item) => (
                  <div key={item.rotulo} className={styles.heroStat}>
                    <strong>{formatarNumero(item.valor)}</strong>
                    <span>{item.rotulo}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className={styles.heroCard}>
            <span className={ui.kicker}>Versículo do dia</span>
            {data.versiculo ? (
              <>
                <p className={styles.heroQuote}>“{data.versiculo.versiculo}”</p>
                <div className={styles.heroRef}>
                  <BookOpen aria-hidden="true" />
                  {data.versiculo.referencia}
                </div>
              </>
            ) : (
              <p className={styles.heroQuote}>
                {loading ? 'Carregando o versículo do dia...' : 'Nenhum versículo cadastrado no momento.'}
              </p>
            )}

            <div className={styles.heroNext}>
              {proximo ? (
                <>
                  <div className={styles.nextTop}>
                    <div>
                      <span className={styles.nextLabel}>Próxima programação</span>
                      <strong>{proximo.nome}</strong>
                    </div>
                    {proximo.hora && <span className={`${ui.badge} ${ui.badgeGreen}`}>{proximo.hora}</span>}
                  </div>
                  <div className={styles.nextMeta}>
                    <CalendarDays aria-hidden="true" />
                    {formatarDataCurta(proximo.data)}
                    {proximo.local && (
                      <>
                        <MapPin aria-hidden="true" />
                        {proximo.local}
                      </>
                    )}
                  </div>
                  {proximo.mostrarContagem && proximo.dataContagem && (
                    <CountdownCard
                      dataEvento={proximo.dataContagem}
                      dataFim={proximo.fimContagem}
                      exibirContagemRegressiva
                      agoraServidor={proximoDados?.agoraServidor || null}
                    />
                  )}
                  <Link href={proximo.href} className={`${ui.btn} ${ui.btnOutline} ${ui.btnSm} ${ui.btnBlock}`}>
                    Ver detalhes do culto
                  </Link>
                </>
              ) : (
                <>
                  <span className={styles.nextLabel}>Próxima programação</span>
                  <strong className={styles.nextEmpty}>
                    {loading ? 'Carregando programação...' : 'Em breve novas programações.'}
                  </strong>
                  <Link href={pageHref('/eventos')} className={`${ui.btn} ${ui.btnOutline} ${ui.btnSm} ${ui.btnBlock}`}>
                    Ver programações
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      </section>

      {horarios.length > 0 && (
        <div className={styles.serviceStrip}>
          <div className={ui.container}>
            <div className={styles.serviceGrid}>
              {horarios.slice(0, 4).map((horario, index) => {
                const Icone = SERVICE_ICONS[index % SERVICE_ICONS.length];
                return (
                  <div key={`${horario.dia}-${horario.horario}`} className={styles.serviceItem}>
                    <Icone aria-hidden="true" />
                    <div>
                      <strong>{horario.nome || horario.dia}</strong>
                      <span>{horario.nome ? `${horario.dia} · ${horario.horario}` : horario.horario}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <section className={ui.section}>
        <div className={ui.container}>
          <div className={ui.sectionHead}>
            <div>
              <span className={ui.kicker}>Agenda</span>
              <h2 className={ui.sectionTitle}>Próximas programações</h2>
              <p className={ui.sectionSub}>
                Cultos, encontros e eventos para você participar com a sua família.
              </p>
            </div>
            <Link href={pageHref('/eventos')} className={`${ui.btn} ${ui.btnGhost} ${ui.btnSm}`}>
              Ver agenda completa
              <ArrowRight aria-hidden="true" />
            </Link>
          </div>
          {data.eventos.length > 0 ? (
            <div className={ui.grid3}>
              {data.eventos.slice(0, 3).map((evento) => (
                <EventoCard key={evento.id} evento={evento} />
              ))}
            </div>
          ) : (
            <div className={ui.empty}>
              {loading ? 'Carregando programações...' : 'Nenhuma programação publicada no momento.'}
            </div>
          )}
        </div>
      </section>

      <section className={styles.verseBand}>
        <div className={`${ui.container} ${styles.verseInner}`}>
          {data.versiculo ? (
            <>
              <blockquote>“{data.versiculo.versiculo}”</blockquote>
              <cite>{data.versiculo.referencia}</cite>
            </>
          ) : (
            <p className={styles.verseEmpty}>
              {loading ? 'Carregando a Palavra do dia...' : 'O versículo do dia aparece aqui quando cadastrado.'}
            </p>
          )}
        </div>
      </section>

      <section className={`${ui.section} ${ui.sectionAlt}`}>
        <div className={ui.container}>
          <div className={ui.sectionHead}>
            <div>
              <span className={ui.kicker}>Mensagens</span>
              <h2 className={ui.sectionTitle}>Palavra que transforma</h2>
              <p className={ui.sectionSub}>
                Ouça, assista e compartilhe as ministrações da nossa igreja.
              </p>
            </div>
            <Link href={pageHref('/pregacoes')} className={`${ui.btn} ${ui.btnGhost} ${ui.btnSm}`}>
              Todas as pregações
              <ArrowRight aria-hidden="true" />
            </Link>
          </div>
          {data.pregacoes.length > 0 ? (
            <div className={ui.grid3}>
              {data.pregacoes.slice(0, 3).map((pregacao) => (
                <SermaoCard key={pregacao.id} pregacao={pregacao} />
              ))}
            </div>
          ) : (
            <div className={ui.empty}>
              {loading ? 'Carregando pregações...' : 'Nenhuma pregação publicada no momento.'}
            </div>
          )}
        </div>
      </section>

      {!slug && <section className={ui.section}>
        <div className={ui.container}>
          <div className={ui.sectionHead}>
            <div>
              <span className={ui.kicker}>Onde estamos</span>
              <h2 className={ui.sectionTitle}>Nossas congregações</h2>
              <p className={ui.sectionSub}>Uma família presente em diferentes comunidades.</p>
            </div>
            <Link href={pageHref('/contato')} className={`${ui.btn} ${ui.btnGhost} ${ui.btnSm}`}>
              Fale conosco
              <ArrowRight aria-hidden="true" />
            </Link>
          </div>
          {data.congregacoes.length > 0 ? (
            <div className={ui.grid4}>
              {data.congregacoes.slice(0, 4).map((congregacao) => (
                <CongregacaoCard key={congregacao.id} congregacao={congregacao} />
              ))}
            </div>
          ) : (
            <div className={ui.empty}>
              {loading ? 'Carregando congregações...' : 'Nenhuma congregação publicada no momento.'}
            </div>
          )}
        </div>
      </section>}

      <section className={`${ui.section} ${ui.sectionAlt}`}>
        <div className={ui.container}>
          <div className={ui.sectionHead}>
            <div>
              <span className={ui.kicker}>Avisos</span>
              <h2 className={ui.sectionTitle}>Fique por dentro</h2>
              <p className={ui.sectionSub}>Comunicados e recados importantes para a igreja.</p>
            </div>
          </div>
          <div className={ui.grid2}>
            <div className={styles.panel}>
              <div className={styles.panelHead}>
                <h3>
                  <Bell aria-hidden="true" />
                  Avisos da igreja
                </h3>
                <span className={`${ui.badge} ${ui.badgeGold}`}>Últimos</span>
              </div>
              <div className={styles.panelBody}>
                {data.avisos.length > 0 ? (
                  data.avisos.slice(0, 3).map((aviso) => <AvisoRow key={aviso.id} aviso={aviso} />)
                ) : (
                  <div className={ui.empty}>
                    {loading ? 'Carregando avisos...' : 'Nenhum aviso publicado no momento.'}
                  </div>
                )}
              </div>
            </div>

            <div className={styles.panel}>
              <div className={styles.panelHead}>
                <h3>
                  <Images aria-hidden="true" />
                  Últimos momentos
                </h3>
                <Link href={pageHref('/galeria')} className={`${ui.btn} ${ui.btnGhost} ${ui.btnXs}`}>
                  Abrir galeria
                </Link>
              </div>
              <div className={styles.panelBody}>
                {data.galeria.length > 0 ? (
                  <div className={styles.albumGrid}>
                    {data.galeria.slice(0, 4).map((item) => (
                      <AlbumTile key={item.id} item={item} />
                    ))}
                  </div>
                ) : (
                  <div className={ui.empty}>
                    {loading ? 'Carregando galeria...' : 'Nenhum momento publicado no momento.'}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {data.publicacoes.length > 0 && (
        <section className={ui.section}>
          <div className={ui.container}>
            <div className={ui.sectionHead}>
              <div>
                <span className={ui.kicker}>Publicações</span>
                <h2 className={ui.sectionTitle}>Comunicados e publicações</h2>
                <p className={ui.sectionSub}>Avisos oficiais e comunicados da igreja.</p>
              </div>
            </div>
            <div className={styles.publicacoesGrid}>
              {data.publicacoes.slice(0, 3).map((publicacao) => {
                const periodo = formatarPeriodoPublicacao(publicacao);
                return (
                  <article key={publicacao.id} className={styles.publicacaoCard}>
                    <div className={styles.publicacaoHeader}>
                      <span className={`${ui.badge} ${ui.badgeGold}`}>
                        {TIPO_PUBLICACAO_LABELS[publicacao.tipo] || publicacao.tipo}
                      </span>
                      {periodo && (
                        <span className={styles.publicacaoPeriodo}>
                          <CalendarDays aria-hidden="true" />
                          {periodo}
                        </span>
                      )}
                    </div>
                    <h3 className={styles.publicacaoTitulo}>{publicacao.titulo}</h3>
                    <p className={styles.publicacaoConteudo}>{publicacao.conteudo}</p>
                  </article>
                );
              })}
            </div>
          </div>
        </section>
      )}

      <section className={styles.ctaBand}>
        <div className={`${ui.container} ${styles.ctaInner}`}>
          <div>
            <span className={ui.kicker}>Venha nos visitar</span>
            <h2 className={styles.ctaTitle}>Há um lugar para você nesta família.</h2>
            <p className={styles.ctaText}>
              Conheça a igreja, participe de um culto e fale com a nossa equipe.
            </p>
          </div>
          <div className={styles.ctaActions}>
            <Link href={pageHref('/contato')} className={`${ui.btn} ${ui.btnPrimary}`}>
              <CalendarDays aria-hidden="true" />
              Agendar uma visita
            </Link>
            {whatsappUrl ? (
              <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className={`${ui.btn} ${ui.btnGhost}`}>
                <Phone aria-hidden="true" />
                Falar no WhatsApp
              </a>
            ) : (
              <Link href={pageHref('/contato')} className={`${ui.btn} ${ui.btnGhost}`}>
                <Phone aria-hidden="true" />
                Falar com a igreja
              </Link>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
