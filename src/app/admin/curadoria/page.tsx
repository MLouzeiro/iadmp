'use client';

import { useCallback, useEffect, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Eye, Star, X } from 'lucide-react';
import PageHead from '@/components/ui/PageHead';
import Badge, { type BadgeVariant } from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import { KpiCard, KpiGrid } from '@/components/ui/KpiCard';
import { useToast } from '@/components/ui/Toast';
import styles from './curadoria.module.css';

type Aba = 'aguardando' | 'destaque' | 'todos' | 'rejeitados';

interface EventoCuradoria {
  id: string;
  nome: string;
  tema: string | null;
  local: string | null;
  dataEvento: string;
  publicarNoSite: boolean;
  destaqueNoPortalGeral: boolean;
  curadoriaStatus: string;
  curadoriaNota: string | null;
  solicitadoPor: { id: string; name: string; email: string } | null;
  curadoriaPor: { id: string; name: string } | null;
  organizacao: { id: string; nome: string; slug: string } | null;
  congregacao: { id: string; nome: string } | null;
}

interface Congregacao {
  id: string;
  nome: string;
}

const LIMIT = 20;

function badgeStatus(e: EventoCuradoria): { label: string; variant: BadgeVariant } {
  if (e.destaqueNoPortalGeral) return { label: 'No portal geral', variant: 'gold' };
  if (e.curadoriaStatus === 'SOLICITADA') return { label: 'Solicitado', variant: 'warn' };
  if (e.curadoriaStatus === 'APROVADA') return { label: 'Aprovado', variant: 'ok' };
  if (e.curadoriaStatus === 'REJEITADA') return { label: 'Rejeitado', variant: 'err' };
  return { label: 'Publicado', variant: 'green' };
}

function dataHora(valor: string): string {
  return new Date(valor).toLocaleString('pt-BR', {
    timeZone: 'America/Fortaleza',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function CuradoriaPage() {
  const { toast, confirm } = useToast();
  const [aba, setAba] = useState<Aba>('aguardando');
  const [eventos, setEventos] = useState<EventoCuradoria[]>([]);
  const [kpis, setKpis] = useState({ aguardando: 0, noPortalGeral: 0, publicados: 0 });
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [carregando, setCarregando] = useState(true);
  const [congregacoes, setCongregacoes] = useState<Congregacao[]>([]);
  const [congregacaoId, setCongregacaoId] = useState('');
  const [de, setDe] = useState('');
  const [ate, setAte] = useState('');
  const [busca, setBusca] = useState('');
  const [preview, setPreview] = useState<EventoCuradoria | null>(null);
  const [rejeitar, setRejeitar] = useState<EventoCuradoria | null>(null);
  const [nota, setNota] = useState('');
  const [processando, setProcessando] = useState(false);

  useEffect(() => {
    fetch('/api/congregacoes')
      .then((r) => (r.ok ? r.json() : []))
      .then((lista) => setCongregacoes(Array.isArray(lista) ? lista : []))
      .catch(() => setCongregacoes([]));
  }, []);

  const fetchEventos = useCallback(async () => {
    setCarregando(true);
    const params = new URLSearchParams({ page: String(page), limit: String(LIMIT) });
    if (aba === 'aguardando') params.set('status', 'SOLICITADA');
    if (aba === 'destaque') params.set('destaque', 'true');
    if (aba === 'rejeitados') params.set('status', 'REJEITADA');
    if (congregacaoId) params.set('congregacaoId', congregacaoId);
    if (de) params.set('de', de);
    if (ate) params.set('ate', ate);
    if (busca.trim()) params.set('q', busca.trim());
    try {
      const res = await fetch(`/api/curadoria/eventos?${params.toString()}`);
      if (res.ok) {
        const dados = await res.json();
        setEventos(dados.eventos || []);
        setTotal(dados.total || 0);
        setKpis(dados.kpis || { aguardando: 0, noPortalGeral: 0, publicados: 0 });
      } else {
        const d = await res.json().catch(() => ({}));
        toast(d.error || 'Erro ao carregar eventos.', 'err');
      }
    } catch {
      toast('Erro ao carregar eventos.', 'err');
    } finally {
      setCarregando(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aba, congregacaoId, de, ate, busca, page]);

  useEffect(() => {
    const timer = setTimeout(fetchEventos, 0);
    return () => clearTimeout(timer);
  }, [fetchEventos]);

  const executarAcao = async (
    evento: EventoCuradoria,
    acao: 'APROVAR' | 'REJEITAR' | 'REMOVER',
    notaAcao?: string
  ) => {
    setProcessando(true);
    try {
      const res = await fetch(`/api/curadoria/eventos/${evento.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acao, nota: notaAcao }),
      });
      if (res.ok) {
        toast(
          acao === 'APROVAR'
            ? 'Evento aprovado e em destaque no portal geral.'
            : acao === 'REJEITAR'
              ? 'Pedido rejeitado.'
              : 'Destaque removido do portal geral.',
          'ok'
        );
        setPreview(null);
        setRejeitar(null);
        setNota('');
        fetchEventos();
      } else {
        const d = await res.json().catch(() => ({}));
        toast(d.error || 'Erro ao executar ação de curadoria.', 'err');
      }
    } catch {
      toast('Erro ao executar ação de curadoria.', 'err');
    } finally {
      setProcessando(false);
    }
  };

  const pedirRemover = (evento: EventoCuradoria) => {
    confirm(
      `Remover "${evento.nome}" do destaque no portal geral?`,
      () => executarAcao(evento, 'REMOVER'),
      { title: 'Remover destaque' }
    );
  };

  const totalPaginas = Math.max(Math.ceil(total / LIMIT), 1);

  return (
    <div className={styles.page}>
      <PageHead
        title="Curadoria do portal geral"
        subtitle="Revise os pedidos das congregações e escolha o que aparece em destaque no portal."
      />

      <KpiGrid>
        <KpiCard label="Pedidos aguardando" value={kpis.aguardando} icon={<Star size={18} />} />
        <KpiCard label="No portal geral" value={kpis.noPortalGeral} icon={<Check size={18} />} />
        <KpiCard label="Publicados (todas)" value={kpis.publicados} icon={<Eye size={18} />} />
      </KpiGrid>

      <section className={styles.panel}>
        <div className={styles.toolbar}>
          <div className={styles.tabs} role="tablist" aria-label="Visão">
            {(
              [
                ['aguardando', 'Aguardando'],
                ['destaque', 'No portal geral'],
                ['todos', 'Todos publicados'],
                ['rejeitados', 'Rejeitados'],
              ] as [Aba, string][]
            ).map(([valor, rotulo]) => (
              <button
                key={valor}
                type="button"
                role="tab"
                aria-selected={aba === valor}
                className={aba === valor ? styles.tabActive : styles.tab}
                onClick={() => {
                  setAba(valor);
                  setPage(1);
                }}
              >
                {rotulo}
              </button>
            ))}
          </div>
          <select
            aria-label="Filtrar congregação"
            value={congregacaoId}
            onChange={(e) => {
              setCongregacaoId(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Todas as congregações</option>
            {congregacoes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </select>
          <label className={styles.campo}>
            De <input type="date" value={de} onChange={(e) => { setDe(e.target.value); setPage(1); }} />
          </label>
          <label className={styles.campo}>
            Até <input type="date" value={ate} onChange={(e) => { setAte(e.target.value); setPage(1); }} />
          </label>
          <input
            className={styles.busca}
            value={busca}
            onChange={(e) => {
              setBusca(e.target.value);
              setPage(1);
            }}
            placeholder="Buscar por nome do evento"
            aria-label="Buscar por nome do evento"
          />
        </div>

        <div className={styles.tableWrap}>
          <table>
            <thead>
              <tr>
                <th>Evento</th>
                <th>Congregação</th>
                <th>Data / hora</th>
                <th>Status</th>
                <th>Solicitado por</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {eventos.map((e) => {
                const badge = badgeStatus(e);
                return (
                  <tr key={e.id}>
                    <td>
                      <div className={styles.nome}>{e.nome}</div>
                      {e.curadoriaNota && <div className={styles.nota}>Nota: {e.curadoriaNota}</div>}
                    </td>
                    <td>{e.organizacao?.nome || e.congregacao?.nome || '—'}</td>
                    <td>{dataHora(e.dataEvento)}</td>
                    <td>
                      <Badge variant={badge.variant}>{badge.label}</Badge>
                    </td>
                    <td>{e.solicitadoPor?.name || '—'}</td>
                    <td>
                      <div className={styles.acoes}>
                        <button
                          type="button"
                          className={styles.acaoIcone}
                          title="Ver detalhes"
                          onClick={() => setPreview(e)}
                        >
                          <Eye size={15} />
                        </button>
                        {e.publicarNoSite && !e.destaqueNoPortalGeral && (
                          <button
                            type="button"
                            className={`${styles.acaoIcone} ${styles.aprovar}`}
                            title="Aprovar e dar destaque no portal geral"
                            disabled={processando}
                            onClick={() => executarAcao(e, 'APROVAR')}
                          >
                            <Check size={15} />
                          </button>
                        )}
                        {e.curadoriaStatus === 'SOLICITADA' && (
                          <button
                            type="button"
                            className={`${styles.acaoIcone} ${styles.rejeitar}`}
                            title="Rejeitar pedido"
                            disabled={processando}
                            onClick={() => {
                              setRejeitar(e);
                              setNota('');
                            }}
                          >
                            <X size={15} />
                          </button>
                        )}
                        {e.destaqueNoPortalGeral && (
                          <button
                            type="button"
                            className={`${styles.acaoIcone} ${styles.rejeitar}`}
                            title="Remover do destaque"
                            disabled={processando}
                            onClick={() => pedirRemover(e)}
                          >
                            <Star size={15} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!eventos.length && (
                <tr>
                  <td colSpan={6} className={styles.empty}>
                    {carregando ? 'Carregando eventos…' : 'Nenhum evento nesta visão.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {totalPaginas > 1 && (
          <div className={styles.paginacao}>
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              <ChevronLeft size={14} /> Anterior
            </Button>
            <span>
              Página {page} de {totalPaginas}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= totalPaginas}
              onClick={() => setPage((p) => p + 1)}
            >
              Próxima <ChevronRight size={14} />
            </Button>
          </div>
        )}
      </section>

      {preview && (
        <div className={styles.overlay} onClick={() => setPreview(null)}>
          <div className={styles.preview} onClick={(ev) => ev.stopPropagation()}>
            <div className={styles.previewHead}>
              <h3>{preview.nome}</h3>
              <button type="button" className={styles.acaoIcone} onClick={() => setPreview(null)}>
                <X size={16} />
              </button>
            </div>
            {(() => {
              const badge = badgeStatus(preview);
              return <Badge variant={badge.variant}>{badge.label}</Badge>;
            })()}
            <dl className={styles.detalhes}>
              <div>
                <dt>Data / hora</dt>
                <dd>{dataHora(preview.dataEvento)} (Horário de Fortaleza)</dd>
              </div>
              <div>
                <dt>Congregação</dt>
                <dd>{preview.organizacao?.nome || preview.congregacao?.nome || '—'}</dd>
              </div>
              <div>
                <dt>Local</dt>
                <dd>{preview.local || '—'}</dd>
              </div>
              <div>
                <dt>Tema</dt>
                <dd>{preview.tema || '—'}</dd>
              </div>
              <div>
                <dt>Solicitado por</dt>
                <dd>{preview.solicitadoPor ? `${preview.solicitadoPor.name} (${preview.solicitadoPor.email})` : '—'}</dd>
              </div>
              {preview.curadoriaPor && (
                <div>
                  <dt>Curadoria por</dt>
                  <dd>{preview.curadoriaPor.name}</dd>
                </div>
              )}
              {preview.curadoriaNota && (
                <div>
                  <dt>Nota da curadoria</dt>
                  <dd>{preview.curadoriaNota}</dd>
                </div>
              )}
            </dl>
            <div className={styles.previewAcoes}>
              {preview.publicarNoSite && !preview.destaqueNoPortalGeral && (
                <Button size="sm" disabled={processando} onClick={() => executarAcao(preview, 'APROVAR')}>
                  <Check size={15} /> Aprovar e destacar
                </Button>
              )}
              {preview.curadoriaStatus === 'SOLICITADA' && (
                <Button
                  size="sm"
                  variant="danger"
                  disabled={processando}
                  onClick={() => {
                    setRejeitar(preview);
                    setNota('');
                  }}
                >
                  <X size={15} /> Rejeitar pedido
                </Button>
              )}
              {preview.destaqueNoPortalGeral && (
                <Button size="sm" variant="outline" disabled={processando} onClick={() => pedirRemover(preview)}>
                  <Star size={15} /> Remover destaque
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {rejeitar && (
        <div className={styles.overlay} onClick={() => setRejeitar(null)}>
          <div className={styles.preview} onClick={(ev) => ev.stopPropagation()}>
            <div className={styles.previewHead}>
              <h3>Rejeitar pedido — {rejeitar.nome}</h3>
              <button type="button" className={styles.acaoIcone} onClick={() => setRejeitar(null)}>
                <X size={16} />
              </button>
            </div>
            <label className={styles.campoNota}>
              Nota para a congregação (opcional)
              <textarea
                value={nota}
                onChange={(e) => setNota(e.target.value)}
                maxLength={500}
                placeholder="Ex.: já existe programação semelhante no mesmo dia."
              />
            </label>
            <div className={styles.previewAcoes}>
              <Button size="sm" disabled={processando} onClick={() => executarAcao(rejeitar, 'REJEITAR', nota.trim() || undefined)}>
                <X size={15} /> Confirmar rejeição
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
