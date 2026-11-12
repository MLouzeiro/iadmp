'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import {
  Calendar, DollarSign, Users, UserPlus, Bell, FileText, Plus, BarChart3,
  ClipboardList, Sparkles, Wallet, ArrowRight, Cake, Clock,
} from 'lucide-react';
import PageHead from '@/components/ui/PageHead';
import Button from '@/components/ui/Button';
import { KpiCard, KpiGrid } from '@/components/ui/KpiCard';
import styles from './dashboard.module.css';

interface Membro {
  id: string;
  nome: string;
  dataNascimento: string | null;
  createdAt?: string;
  congregacao?: { id: string; nome: string } | null;
}

interface MembroResponse {
  membros: Membro[];
  total: number;
}

interface Evento {
  id: string;
  nome: string;
  dataEvento: string;
  status: string;
  local: string | null;
  congregacao?: { id: string; nome: string } | null;
  avaliacao?: { presencaEstimada: number | null } | null;
}

interface Lancamento {
  valor: number | string;
  generoMovimentacao: string;
  categoria: string;
  quando: string;
}

interface AuditoriaRegistro {
  id: string;
  acao: string;
  entidade: string;
  createdAt: string;
  user?: { name: string | null } | null;
}

interface DashboardLegado {
  totalMembros: number;
  eventosFuturos: number;
  avisosAtivos: number;
}

interface SemanaPresenca {
  inicio: Date;
  rotulo: string;
  valor: number;
}

const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MESES_LONGOS = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];
const CORES_DONUT = [
  'var(--color-primary)',
  'var(--color-info)',
  'var(--color-success)',
  'color-mix(in srgb, var(--color-warning) 80%, transparent)',
  'color-mix(in srgb, var(--text-muted) 35%, transparent)',
];

function orgQuery() {
  const orgId = typeof window !== 'undefined' ? localStorage.getItem('iadmp-current-org') : '';
  return orgId ? `&organizacaoId=${encodeURIComponent(orgId)}` : '';
}

async function buscarJson<T>(url: string, signal: AbortSignal): Promise<T | null> {
  try {
    const resposta = await fetch(url, { signal, cache: 'no-store' });
    if (!resposta.ok) return null;
    return (await resposta.json()) as T;
  } catch {
    return null;
  }
}

function inicioDoDiaUTC(data: Date) {
  return new Date(Date.UTC(data.getFullYear(), data.getMonth(), data.getDate()));
}

function adicionarDias(data: Date, dias: number) {
  const copia = new Date(data);
  copia.setUTCDate(copia.getUTCDate() + dias);
  return copia;
}

function inicioDaSemana(data: Date) {
  const copia = inicioDoDiaUTC(data);
  const dia = copia.getUTCDay();
  const deslocamento = (dia + 6) % 7;
  return adicionarDias(copia, -deslocamento);
}

function formatarNumero(valor: number) {
  return new Intl.NumberFormat('pt-BR').format(valor);
}

function formatarMoeda(valor: number) {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(valor);
}

function valorNumerico(valor: number | string) {
  return typeof valor === 'string' ? Number.parseFloat(valor) || 0 : valor;
}

function dataLongaHoje(data: Date) {
  const texto = data.toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function saudacao() {
  const hora = new Date().getHours();
  if (hora < 12) return 'Bom dia';
  if (hora < 18) return 'Boa tarde';
  return 'Boa noite';
}

function partesDaData(iso: string) {
  const data = new Date(iso);
  return {
    dia: String(data.getUTCDate()).padStart(2, '0'),
    mes: MESES_CURTOS[data.getUTCMonth()] || '',
  };
}

function rotuloStatus(status: string) {
  const labels: Record<string, string> = {
    PLANEJADO: 'Planejado',
    EM_ANDAMENTO: 'Em andamento',
    CONCLUIDO: 'Concluído',
    CANCELADO: 'Cancelado',
  };
  return labels[status] || status;
}

function classeStatus(status: string) {
  if (status === 'EM_ANDAMENTO') return styles.badgeBlue;
  if (status === 'CONCLUIDO') return styles.badgeGreen;
  if (status === 'CANCELADO') return styles.badgeRed;
  return styles.badgeGold;
}

function tempoRelativo(iso: string) {
  const diferenca = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(diferenca) || diferenca < 0) return 'agora';
  const minutos = Math.floor(diferenca / 60000);
  if (minutos < 1) return 'agora';
  if (minutos < 60) return `há ${minutos} min`;
  const horas = Math.floor(minutos / 60);
  if (horas < 24) return `há ${horas} h`;
  const dias = Math.floor(horas / 24);
  if (dias === 1) return 'ontem';
  return `há ${dias} dias`;
}

function tituloAuditoria(registro: AuditoriaRegistro) {
  const acao = registro.acao.toUpperCase();
  if (acao === 'CREATE') return `Novo registro em ${registro.entidade}`;
  if (acao === 'UPDATE') return `${registro.entidade} atualizado`;
  if (acao === 'DELETE') return `${registro.entidade} removido`;
  if (acao === 'LOGIN') return 'Acesso ao painel';
  const legivel = registro.acao.replace(/_/g, ' ').toLowerCase();
  return `${legivel.charAt(0).toUpperCase()}${legivel.slice(1)} · ${registro.entidade}`;
}

export default function AdminDashboard() {
  const router = useRouter();
  const { data: session } = useSession();
  const [carregando, setCarregando] = useState(true);
  const [membros, setMembros] = useState<Membro[]>([]);
  const [totalMembros, setTotalMembros] = useState(0);
  const [eventos, setEventos] = useState<Evento[]>([]);
  const [lancamentos, setLancamentos] = useState<Lancamento[] | null>(null);
  const [auditoria, setAuditoria] = useState<AuditoriaRegistro[] | null>(null);
  const [dashboard, setDashboard] = useState<DashboardLegado | null>(null);

  const hoje = useMemo(() => inicioDoDiaUTC(new Date()), []);

  useEffect(() => {
    const controller = new AbortController();
    const query = orgQuery();

    Promise.all([
      buscarJson<MembroResponse>(`/api/membros?status=ATIVO&limit=2000${query}`, controller.signal),
      buscarJson<Evento[]>(`/api/eventos?_=1${query}`, controller.signal),
      buscarJson<Lancamento[]>(`/api/financeiro?_=1${query}`, controller.signal),
      buscarJson<{ registros: AuditoriaRegistro[] }>(`/api/gestao/auditoria?limit=4${query}`, controller.signal),
      buscarJson<DashboardLegado>(`/api/dashboard?_=1${query}`, controller.signal),
    ]).then(([membrosRes, eventosRes, financeiroRes, auditoriaRes, dashboardRes]) => {
      if (controller.signal.aborted) return;
      const listaMembros = membrosRes?.membros || [];
      setMembros(listaMembros);
      setTotalMembros(Number(membrosRes?.total) || listaMembros.length);
      setEventos(Array.isArray(eventosRes) ? eventosRes : []);
      setLancamentos(Array.isArray(financeiroRes) ? financeiroRes : null);
      setAuditoria(Array.isArray(auditoriaRes?.registros) ? auditoriaRes.registros : null);
      setDashboard(dashboardRes);
      setCarregando(false);
    }).catch(() => {
      if (!controller.signal.aborted) setCarregando(false);
    });

    return () => controller.abort();
  }, []);

  const eventosFuturos = useMemo(
    () =>
      eventos
        .filter((evento) => {
          if (evento.status === 'CANCELADO') return false;
          return inicioDoDiaUTC(new Date(evento.dataEvento)) >= hoje;
        })
        .sort((a, b) => new Date(a.dataEvento).getTime() - new Date(b.dataEvento).getTime()),
    [eventos, hoje]
  );

  const eventosDaSemana = eventosFuturos.filter(
    (evento) => inicioDoDiaUTC(new Date(evento.dataEvento)).getTime() <= adicionarDias(hoje, 7).getTime()
  ).length;

  const aniversariantes = useMemo(() => {
    return membros
      .filter((membro) => membro.dataNascimento)
      .map((membro) => {
        const nascimento = new Date(membro.dataNascimento as string);
        const mes = nascimento.getUTCMonth();
        const dia = nascimento.getUTCDate();
        let aniversario = new Date(Date.UTC(hoje.getUTCFullYear(), mes, dia));
        if (aniversario < hoje) {
          aniversario = new Date(Date.UTC(hoje.getUTCFullYear() + 1, mes, dia));
        }
        const dias = Math.round((aniversario.getTime() - hoje.getTime()) / 86400000);
        return { membro, aniversario, dias };
      })
      .filter((item) => item.dias >= 0 && item.dias <= 7)
      .sort((a, b) => a.dias - b.dias);
  }, [membros, hoje]);

  const novosNoMes = useMemo(() => {
    return membros.filter((membro) => {
      if (!membro.createdAt) return false;
      const criado = new Date(membro.createdAt);
      return criado.getUTCFullYear() === hoje.getUTCFullYear() && criado.getUTCMonth() === hoje.getUTCMonth();
    }).length;
  }, [membros, hoje]);

  const ofertas = useMemo(() => {
    if (!lancamentos) return null;
    const inicioMes = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth(), 1));
    const inicioMesAnterior = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth() - 1, 1));
    const somar = (inicio: Date, fim: Date) =>
      lancamentos
        .filter((lancamento) => {
          const quando = new Date(lancamento.quando);
          return (
            quando >= inicio &&
            quando < fim &&
            lancamento.generoMovimentacao === 'ENTRADA' &&
            lancamento.categoria === 'OFERTA'
          );
        })
        .reduce((soma, lancamento) => soma + valorNumerico(lancamento.valor), 0);

    return {
      atual: somar(inicioMes, new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth() + 1, 1))),
      anterior: somar(inicioMesAnterior, inicioMes),
    };
  }, [lancamentos, hoje]);

  const variacaoOfertas = ofertas && ofertas.anterior > 0
    ? ((ofertas.atual - ofertas.anterior) / ofertas.anterior) * 100
    : null;

  const semanasPresenca = useMemo<SemanaPresenca[]>(() => {
    const semanaAtual = inicioDaSemana(hoje);
    const semanas: SemanaPresenca[] = [];
    for (let indice = 6; indice >= 0; indice -= 1) {
      const inicio = adicionarDias(semanaAtual, -indice * 7);
      const fim = adicionarDias(inicio, 7);
      const valor = eventos.reduce((soma, evento) => {
        const presenca = evento.avaliacao?.presencaEstimada;
        if (!presenca) return soma;
        const data = new Date(evento.dataEvento);
        return data >= inicio && data < fim ? soma + presenca : soma;
      }, 0);
      semanas.push({
        inicio,
        rotulo: `${String(inicio.getUTCDate()).padStart(2, '0')}/${String(inicio.getUTCMonth() + 1).padStart(2, '0')}`,
        valor,
      });
    }
    return semanas;
  }, [eventos, hoje]);

  const totalPresenca = semanasPresenca.reduce((soma, semana) => soma + semana.valor, 0);
  const semanasComRegistro = semanasPresenca.filter((semana) => semana.valor > 0).length;
  const mediaPresenca = semanasComRegistro > 0 ? Math.round(totalPresenca / semanasComRegistro) : 0;
  const maiorPresenca = Math.max(1, ...semanasPresenca.map((semana) => semana.valor));

  const distribuicaoCongregacoes = useMemo(() => {
    const contagem = new Map<string, number>();
    membros.forEach((membro) => {
      const nome = membro.congregacao?.nome || 'Sem congregação';
      contagem.set(nome, (contagem.get(nome) || 0) + 1);
    });
    const ordenado = Array.from(contagem.entries())
      .map(([nome, quantidade]) => ({ nome, quantidade }))
      .sort((a, b) => b.quantidade - a.quantidade);
    const principais = ordenado.slice(0, 4);
    const outras = ordenado.slice(4).reduce((soma, item) => soma + item.quantidade, 0);
    if (outras > 0) principais.push({ nome: 'Outras', quantidade: outras });
    return principais;
  }, [membros]);

  const totalDistribuicao = distribuicaoCongregacoes.reduce((soma, item) => soma + item.quantidade, 0);

  const segmentosDonut = distribuicaoCongregacoes.map((item, indice) => {
    const inicio = distribuicaoCongregacoes
      .slice(0, indice)
      .reduce(
        (soma, anterior) =>
          soma + (totalDistribuicao > 0 ? (anterior.quantidade / totalDistribuicao) * 100 : 0),
        0
      );
    const fim = inicio + (totalDistribuicao > 0 ? (item.quantidade / totalDistribuicao) * 100 : 0);
    return `${CORES_DONUT[Math.min(indice, CORES_DONUT.length - 1)]} ${inicio}% ${fim}%`;
  });
  const fundoDonut = segmentosDonut.length
    ? `conic-gradient(${segmentosDonut.join(', ')})`
    : 'conic-gradient(var(--border-color) 0 100%)';

  const totalMembrosExibido = totalMembros || dashboard?.totalMembros || 0;
  const nomeCompleto = session?.user?.name?.trim() || '';
  const primeiroNome = nomeCompleto ? nomeCompleto.split(/\s+/)[0] : 'Administrador';

  return (
    <div className={styles.dashboard}>
      <PageHead
        title={`${saudacao()}, ${primeiroNome}`}
        subtitle={`${dataLongaHoje(new Date())} • Resumo geral da igreja`}
        actions={
          <>
            <Button
              variant="ghost"
              size="sm"
              icon={<FileText size={15} />}
              onClick={() => router.push('/admin/relatorios')}
            >
              Relatórios
            </Button>
            <Button
              size="sm"
              icon={<Plus size={15} />}
              onClick={() => router.push('/admin/eventos')}
            >
              Novo evento
            </Button>
          </>
        }
      />

      <div className={styles.kpiBlock}>
        <KpiGrid>
          <KpiCard
            label="Membros ativos"
            value={formatarNumero(totalMembrosExibido)}
            icon={<Users size={22} />}
            variation={
              novosNoMes > 0
                ? { direction: 'up', text: `+${novosNoMes} este mês` }
                : { direction: 'none', text: 'Sem novos este mês' }
            }
            detail={<span className={styles.kpiNote}>Ativos no cadastro</span>}
          />
          <KpiCard
            label="Visitantes"
            value="—"
            icon={<UserPlus size={22} />}
            variation={{ direction: 'none', text: 'Sem cadastro' }}
            detail={<span className={styles.kpiNote}>O sistema não registra visitantes</span>}
          />
          <KpiCard
            label="Eventos ativos"
            value={formatarNumero(eventosFuturos.length)}
            icon={<Calendar size={22} />}
            variation={{
              direction: 'none',
              text: eventosDaSemana > 0 ? `${eventosDaSemana} esta semana` : 'Nenhum esta semana',
            }}
            detail={<span className={styles.kpiNote}>Futuros e em andamento</span>}
          />
          <KpiCard
            label="Ofertas do mês"
            value={ofertas ? formatarMoeda(ofertas.atual) : '—'}
            icon={<DollarSign size={22} />}
            variation={
              ofertas && variacaoOfertas !== null
                ? {
                    direction: variacaoOfertas >= 0 ? 'up' : 'down',
                    text: `${variacaoOfertas >= 0 ? '+' : ''}${variacaoOfertas.toFixed(1).replace('.', ',')}% vs mês anterior`,
                  }
                : undefined
            }
            detail={
              <span className={styles.kpiNote}>
                {ofertas ? 'Ofertas recebidas no mês' : 'Sem permissão financeira'}
              </span>
            }
          />
        </KpiGrid>
      </div>

      <div className={styles.dashGrid}>
        <section className={styles.panel}>
          <div className={styles.panelHead}>
            <div>
              <h3 className={styles.panelTitle}>Presença nos cultos</h3>
              <p className={styles.panelSub}>Últimas 7 semanas</p>
            </div>
            <span className={`${styles.badge} ${styles.badgeGreen}`}>
              <BarChart3 size={12} />
              {semanasComRegistro > 0 ? `${semanasComRegistro} semanas com registro` : 'Sem registros'}
            </span>
          </div>
          <div className={styles.chartWrap}>
            <div className={styles.bars}>
              {semanasPresenca.map((semana, indice) => (
                <div className={styles.barCol} key={semana.inicio.toISOString()}>
                  <strong className={styles.barValue}>
                    {semana.valor > 0 ? formatarNumero(semana.valor) : '—'}
                  </strong>
                  <div
                    className={`${styles.bar} ${indice % 2 ? styles.barAlt : ''}`}
                    style={{ height: semana.valor > 0 ? `${Math.round((semana.valor / maiorPresenca) * 100)}%` : '4px' }}
                  />
                  <span className={styles.barLabel}>{semana.rotulo}</span>
                </div>
              ))}
            </div>
          </div>
          <div className={styles.legend}>
            <span><i className={styles.legendGold} />Cultos regulares</span>
            <span><i className={styles.legendBlue} />Eventos especiais</span>
            <span className={styles.legendMuted}>
              {semanasComRegistro > 0 ? `Média: ${formatarNumero(mediaPresenca)} pessoas` : 'Sem presença registrada'}
            </span>
          </div>
        </section>

        <section className={styles.panel}>
          <div className={styles.panelHead}>
            <h3 className={styles.panelTitle}>Membros por congregação</h3>
            <Link href="/admin/organizacoes" className={styles.smallAction}>Ver tudo</Link>
          </div>
          <div className={`${styles.panelBody} ${styles.donutWrap}`}>
            <div className={styles.donut} style={{ background: fundoDonut }}>
              <div className={styles.donutMid}>
                <strong>{formatarNumero(totalDistribuicao)}</strong>
                <span>membros</span>
              </div>
            </div>
            <div className={styles.distList}>
              {distribuicaoCongregacoes.length === 0 ? (
                <p className={styles.distEmpty}>Nenhum membro ativo cadastrado.</p>
              ) : (
                distribuicaoCongregacoes.map((item, indice) => (
                  <div className={styles.distRow} key={item.nome}>
                    <span className={styles.distLabel}>
                      <i style={{ background: CORES_DONUT[Math.min(indice, CORES_DONUT.length - 1)] }} />
                      {item.nome}
                    </span>
                    <strong
                      className={styles.distValue}
                      title={`${formatarNumero(item.quantidade)} membros`}
                    >
                      {totalDistribuicao > 0 ? `${Math.round((item.quantidade / totalDistribuicao) * 100)}%` : '0%'}
                    </strong>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      </div>

      <div className={styles.dashGrid}>
        <section className={styles.panel}>
          <div className={styles.panelHead}>
            <h3 className={styles.panelTitle}>Próximos eventos</h3>
            <Link href="/admin/eventos" className={styles.smallAction}>Agenda completa</Link>
          </div>
          <div className={styles.list}>
            {eventosFuturos.length === 0 ? (
              <div className={styles.emptyList}>
                <Calendar size={30} />
                <p>Nenhum evento futuro cadastrado.</p>
              </div>
            ) : (
              eventosFuturos.slice(0, 4).map((evento) => {
                const data = partesDaData(evento.dataEvento);
                return (
                  <Link href="/admin/eventos" className={styles.listItem} key={evento.id}>
                    <span className={styles.dateChip}>
                      <strong>{data.dia}</strong>
                      <span>{data.mes}</span>
                    </span>
                    <span className={styles.itemTxt}>
                      <strong className={styles.itemTitle}>{evento.nome}</strong>
                      <small className={styles.itemSub}>
                        {evento.local || evento.congregacao?.nome || 'Local a definir'}
                      </small>
                    </span>
                    <span className={`${styles.badge} ${classeStatus(evento.status)}`}>
                      {rotuloStatus(evento.status)}
                    </span>
                  </Link>
                );
              })
            )}
          </div>
        </section>

        <section className={styles.panel}>
          <div className={styles.panelHead}>
            <h3 className={styles.panelTitle}>Aniversariantes da semana</h3>
            <span className={`${styles.badge} ${styles.badgeGold}`}>
              {aniversariantes.length} {aniversariantes.length === 1 ? 'pessoa' : 'pessoas'}
            </span>
          </div>
          <div className={styles.list}>
            {aniversariantes.length === 0 ? (
              <div className={styles.emptyList}>
                <Cake size={30} />
                <p>Nenhum aniversariante nos próximos 7 dias.</p>
              </div>
            ) : (
              aniversariantes.map(({ membro, aniversario, dias }) => (
                <div className={styles.listItem} key={membro.id}>
                  <span className={`${styles.avatar} ${styles.avatarSm}`}>
                    {membro.nome.slice(0, 2).toUpperCase()}
                  </span>
                  <span className={styles.itemTxt}>
                    <strong className={styles.itemTitle}>{membro.nome}</strong>
                    <small className={styles.itemSub}>
                      {dias === 0
                        ? 'Hoje'
                        : `${aniversario.getUTCDate()} de ${MESES_LONGOS[aniversario.getUTCMonth()]}`}
                    </small>
                  </span>
                  <Sparkles size={15} className={styles.sparkle} />
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      <div className={styles.dashGrid}>
        <section className={styles.panel}>
          <div className={styles.panelHead}>
            <h3 className={styles.panelTitle}>Atividades recentes</h3>
            <Link href="/admin/gestao/auditoria" className={styles.smallAction}>Auditoria</Link>
          </div>
          <div className={styles.panelBody}>
            {auditoria === null ? (
              <div className={styles.emptyList}>
                <ClipboardList size={30} />
                <p>Sem permissão para consultar a auditoria.</p>
              </div>
            ) : auditoria.length === 0 ? (
              <div className={styles.emptyList}>
                <Clock size={30} />
                <p>Nenhuma atividade registrada.</p>
              </div>
            ) : (
              <div className={styles.timeline}>
                {auditoria.map((registro) => (
                  <div className={styles.tlItem} key={registro.id}>
                    <strong>{tituloAuditoria(registro)}</strong>
                    <span>
                      {registro.user?.name || 'Sistema'} · {registro.entidade} · {tempoRelativo(registro.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        <section className={styles.panel}>
          <div className={styles.panelHead}>
            <h3 className={styles.panelTitle}>Ações rápidas</h3>
          </div>
          <div className={`${styles.panelBody} ${styles.quickGrid}`}>
            <Link href="/admin/membros" className={styles.quickCard}>
              <span className={styles.quickIcon}><UserPlus size={18} /></span>
              <span>
                <strong>Novo membro</strong>
                <small>Cadastrar pessoa</small>
              </span>
            </Link>
            <Link href="/admin/eventos" className={styles.quickCard}>
              <span className={styles.quickIcon}><Calendar size={18} /></span>
              <span>
                <strong>Novo evento</strong>
                <small>Criar encontro</small>
              </span>
            </Link>
            <Link href="/admin/avisos" className={styles.quickCard}>
              <span className={styles.quickIcon}><Bell size={18} /></span>
              <span>
                <strong>Novo aviso</strong>
                <small>Comunicar igreja</small>
              </span>
            </Link>
            <Link href="/admin/financeiro" className={styles.quickCard}>
              <span className={styles.quickIcon}><Wallet size={18} /></span>
              <span>
                <strong>Lançamento</strong>
                <small>Registrar valor</small>
              </span>
            </Link>
          </div>
        </section>
      </div>

      <div className={styles.footNote}>
        <span>
          <ArrowRight size={13} /> Dados atualizados diretamente do sistema, sem números de demonstração.
        </span>
        {carregando && <span className={styles.loadingTag}>Carregando dados...</span>}
      </div>
    </div>
  );
}
