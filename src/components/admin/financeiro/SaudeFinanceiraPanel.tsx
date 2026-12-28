'use client';

import { useCallback, useEffect, useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Gauge,
  PiggyBank,
  Plus,
  Settings2,
  Target,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import Panel from '@/components/ui/Panel';
import Button from '@/components/ui/Button';
import Badge from '@/components/ui/Badge';
import Progress from '@/components/ui/Progress';
import Modal, { ModalField } from '@/components/ui/Modal';
import ChartBars from '@/components/ui/ChartBars';
import { KpiCard, KpiGrid } from '@/components/ui/KpiCard';
import { useToast } from '@/components/ui/Toast';
import PagamentoDespesaModal from './PagamentoDespesaModal';
import { useOrganizacoes } from '@/hooks/useOrganizacoes';
import { formatarMoeda, type SaudeFinanceira } from '@/lib/financeiro-saude';
import { formatarDataHora } from '@/lib/datas';
import styles from './saude.module.css';

interface OrcamentoItem {
  id: string;
  congregacaoId: string;
  congregacaoNome: string | null;
  categoriaFinanceiraId: string;
  categoriaNome: string;
  anoMes: string;
  valorPrevisto: number;
  realizado: number;
  percentual: number | null;
  excedido: boolean;
}

interface ComparativoCongregacao {
  congregacaoId: string;
  nome: string;
  receitas: number;
  despesas: number;
  resultado: number;
}

interface SaudePayload {
  escopo: { isMaster: boolean; modo: string; congregacaoId: string | null };
  periodo: { mes: string; label: string; inicio: string; fim: string };
  configuracao: {
    fundoReservaMetaMeses: number;
    fundoReservaAtual: number;
    despesaFixaMensal: number;
    mesesHistorico: number;
    organizacoes: number;
  };
  saude: SaudeFinanceira;
  orcamento: {
    mes: string;
    itens: OrcamentoItem[];
    totalPrevisto: number;
    totalRealizado: number;
    excedidos: number;
  };
  comparativoCongregacoes: ComparativoCongregacao[];
  fechamento?: FechamentoResumo | null;
  saldoAcumulado: number;
}

interface FechamentoResumo {
  ultimoFechado: { anoMes: string; fechadoEm: string | null; fechadoPor: string | null } | null;
  pendentes: { anoMes: string; reaberto: boolean; reabertoEm: string | null; reabertoPor: string | null; motivoReabertura: string | null }[];
}

const MESES_CURTOS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const rotuloMes = (anoMes: string) => {
  const [a, m] = anoMes.split('-');
  return `${MESES_CURTOS[Number(m) - 1] ?? m}/${a}`;
};

/** Situação do fechamento mensal da igreja: último mês fechado e meses anteriores em aberto. */
export function FechamentoMensalPanel({ f }: { f: FechamentoResumo | null | undefined }) {
  return (
    <Panel title="Fechamento mensal" bodyClassName={styles.panelBody}>
      {!f ? (
        <p className={styles.vazio}>Selecione uma igreja para ver a situação do fechamento mensal.</p>
      ) : (
        <>
          <p>
            {f.ultimoFechado ? (
              <>
                Último mês fechado: <strong>{rotuloMes(f.ultimoFechado.anoMes)}</strong>
                {f.ultimoFechado.fechadoEm && <> em {formatarDataHora(f.ultimoFechado.fechadoEm)}</>}
                {f.ultimoFechado.fechadoPor && <> por {f.ultimoFechado.fechadoPor}</>}.
              </>
            ) : (
              <>Nenhum mês fechado nos últimos 12 meses.</>
            )}
          </p>
          {f.pendentes.length === 0 ? (
            <p><Badge variant="ok">Em dia</Badge> Todos os meses anteriores com movimento estão fechados.</p>
          ) : (
            <table className={styles.miniTable} aria-label="Meses sem fechamento">
              <thead><tr><th>Mês</th><th>Situação</th><th>Reabertura</th></tr></thead>
              <tbody>
                {f.pendentes.map((p) => (
                  <tr key={p.anoMes}>
                    <td>{rotuloMes(p.anoMes)}</td>
                    <td><Badge variant="warn">{p.reaberto ? 'Reaberto' : 'Não fechado'}</Badge></td>
                    <td>
                      {p.reaberto
                        ? `${p.reabertoEm ? formatarDataHora(p.reabertoEm) : ''}${p.reabertoPor ? ` por ${p.reabertoPor}` : ''}${p.motivoReabertura ? ` — ${p.motivoReabertura}` : ''}`
                        : '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className={styles.aviso}>Meses sem fechamento podem receber lançamentos e alterar os indicadores.</p>
        </>
      )}
    </Panel>
  );
}

interface DespesaPendente {
  id: string;
  descricao: string;
  valor: number;
  vencimento: string;
  status: string;
  fornecedor?: string | null;
  observacoes?: string | null;
  categoriaFinanceira?: { id: string; nome: string } | null;
  congregacao?: { id: string; nome: string } | null;
  motivoRejeicao?: string | null;
}

interface Categoria {
  id: string;
  nome: string;
  genero: string;
  ativo?: boolean;
}

interface Congregacao {
  id: string;
  nome: string;
  organizacaoId: string;
  organizacao?: { nome: string };
}

function mascararCnpj(v: string): string {
  const d = v.replace(/\D/g, '').slice(0, 14);
  return d
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d)/, '$1-$2');
}

function nivelBadge(nivel: string): 'ok' | 'warn' | 'err' | 'info' {
  if (nivel === 'SAUDAVEL') return 'ok';
  if (nivel === 'ATENCAO') return 'warn';
  if (nivel === 'ALERTA') return 'warn';
  return 'err';
}

const STATUS_DESPESA: Record<string, { label: string; variant: 'ok' | 'warn' | 'err' | 'mut' }> = {
  PENDENTE: { label: 'Pendente', variant: 'mut' },
  AGUARDANDO_APROVACAO: { label: 'Aguardando aprovação', variant: 'warn' },
  APROVADA: { label: 'Aprovada', variant: 'ok' },
  REJEITADA: { label: 'Rejeitada', variant: 'err' },
  PAGA: { label: 'Paga', variant: 'ok' },
  CANCELADA: { label: 'Cancelada', variant: 'mut' },
};

function money(v: number | null | undefined) {
  return formatarMoeda(v ?? 0);
}

function vencida(iso: string) {
  return iso.slice(0, 10) < new Date().toISOString().slice(0, 10);
}

export default function SaudeFinanceiraPanel({ isMaster = false }: { isMaster?: boolean }) {
  const { toast, confirm } = useToast();
  const { orgs, multiOrg, orgAtualId } = useOrganizacoes();
  const [data, setData] = useState<SaudePayload | null>(null);
  const [despesas, setDespesas] = useState<DespesaPendente[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [congregacoes, setCongregacoes] = useState<Congregacao[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState('');

  const [configOpen, setConfigOpen] = useState(false);
  const [configForm, setConfigForm] = useState<Record<string, string>>({});
  const [salvandoConfig, setSalvandoConfig] = useState(false);

  const [despesaOpen, setDespesaOpen] = useState(false);
  const [despesaEditando, setDespesaEditando] = useState<string | null>(null);
  const [despesaForm, setDespesaForm] = useState<Record<string, string>>({});
  const [salvandoDespesa, setSalvandoDespesa] = useState(false);

  const [pagando, setPagando] = useState<DespesaPendente | null>(null);

  const [orcamentoOpen, setOrcamentoOpen] = useState(false);
  const [orcamentoForm, setOrcamentoForm] = useState<Record<string, string>>({});
  const [salvandoOrcamento, setSalvandoOrcamento] = useState(false);

  const carregar = useCallback(async () => {
    setLoading(true);
    setErro('');
    try {
      const [saudeRes, despRes] = await Promise.all([
        fetch('/api/financeiro/saude'),
        fetch('/api/financeiro/despesas-pendentes?status=EM_ABERTO'),
      ]);
      if (!saudeRes.ok) throw new Error('saude');
      setData(await saudeRes.json());
      setDespesas(despRes.ok ? await despRes.json() : []);
    } catch {
      setErro('Não foi possível carregar a saúde financeira. Verifique suas permissões e tente novamente.');
      setData(null);
      setDespesas([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => { void carregar(); }, 0);
    return () => clearTimeout(timer);
  }, [carregar]);

  useEffect(() => {
    fetch('/api/financeiro/categorias')
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => setCategorias(Array.isArray(d) ? d : []))
      .catch(() => setCategorias([]));
    fetch('/api/congregacoes')
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => setCongregacoes(Array.isArray(d) ? d : []))
      .catch(() => setCongregacoes([]));
  }, []);

  const saude = data?.saude;
  const score = saude?.score;
  const config = data?.configuracao;

  const congregacaoPadrao = useMemo(() => {
    if (congregacoes.length === 1) return congregacoes[0].id;
    return congregacoes[0]?.id || '';
  }, [congregacoes]);

  const openConfig = () => {
    setConfigForm({
      organizacaoId: orgAtualId || orgs[0]?.id || '',
      fundoReservaMetaMeses: String(config?.fundoReservaMetaMeses ?? 6),
      fundoReservaAtual: String(config?.fundoReservaAtual ?? 0),
      despesaFixaMensal: String(config?.despesaFixaMensal ?? 0),
      mesesHistorico: String(config?.mesesHistorico ?? 6),
      cnpj: '',
      valorAlcadaAprovacao: '',
      percentualRepasse: '',
      baseRepasse: 'DIZIMO',
    });
    setConfigOpen(true);
    const orgId = orgAtualId || orgs[0]?.id || '';
    fetch(`/api/financeiro/configuracao${orgId ? `?organizacaoId=${encodeURIComponent(orgId)}` : ''}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const c = typeof d?.cnpj === 'string' ? mascararCnpj(d.cnpj) : '';
        const alcada = d?.valorAlcadaAprovacao != null && Number(d.valorAlcadaAprovacao) > 0 ? String(d.valorAlcadaAprovacao) : '';
        const pct = d?.percentualRepasse != null ? String(d.percentualRepasse) : '';
        const base = typeof d?.baseRepasse === 'string' ? d.baseRepasse : 'DIZIMO';
        setConfigForm((p) => ({ ...p, ...(c ? { cnpj: c } : {}), valorAlcadaAprovacao: alcada, percentualRepasse: pct, baseRepasse: base }));
      })
      .catch(() => {});
  };

  const salvarConfig = async () => {
    setSalvandoConfig(true);
    try {
      const res = await fetch('/api/financeiro/configuracao', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          organizacaoId: configForm.organizacaoId || undefined,
          fundoReservaMetaMeses: Number(configForm.fundoReservaMetaMeses || 6),
          fundoReservaAtual: Number(configForm.fundoReservaAtual || 0),
          despesaFixaMensal: Number(configForm.despesaFixaMensal || 0),
          mesesHistorico: Number(configForm.mesesHistorico || 6),
          cnpj: (configForm.cnpj || '').replace(/\D/g, ''),
          valorAlcadaAprovacao: configForm.valorAlcadaAprovacao?.trim() ? Number(configForm.valorAlcadaAprovacao) : null,
          ...(isMaster ? {
            percentualRepasse: configForm.percentualRepasse?.trim() ? Number(configForm.percentualRepasse.replace(',', '.')) : null,
            baseRepasse: configForm.baseRepasse || 'DIZIMO',
          } : {}),
        }),
      });
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        throw new Error(e.error || 'Erro ao salvar configuração.');
      }
      toast('Configuração financeira atualizada.', 'ok');
      setConfigOpen(false);
      carregar();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Erro ao salvar configuração.', 'err');
    } finally {
      setSalvandoConfig(false);
    }
  };

  const openNovaDespesa = (item?: DespesaPendente) => {
    setDespesaEditando(item?.id || null);
    setDespesaForm({
      congregacaoId: item?.congregacao?.id || congregacaoPadrao,
      descricao: item?.descricao || '',
      valor: item ? String(item.valor) : '',
      vencimento: item ? item.vencimento.slice(0, 10) : '',
      categoriaFinanceiraId: item?.categoriaFinanceira?.id || '',
      fornecedor: item?.fornecedor || '',
      observacoes: item?.observacoes || '',
      status: item?.status || 'PENDENTE',
    });
    setDespesaOpen(true);
  };

  const organizacaoDaCongregacao = (congregacaoId: string) =>
    congregacoes.find((c) => c.id === congregacaoId)?.organizacaoId;

  const salvarDespesa = async () => {
    if (!despesaForm.descricao?.trim() || !despesaForm.valor || !despesaForm.vencimento) {
      toast('Informe descrição, valor e vencimento.', 'warn');
      return;
    }
    setSalvandoDespesa(true);
    try {
      const congregacaoId = despesaForm.congregacaoId || congregacaoPadrao;
      const res = await fetch(
        despesaEditando ? `/api/financeiro/despesas-pendentes/${despesaEditando}` : '/api/financeiro/despesas-pendentes',
        {
          method: despesaEditando ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            organizacaoId: data?.escopo.isMaster ? organizacaoDaCongregacao(congregacaoId) : undefined,
            congregacaoId,
            descricao: despesaForm.descricao,
            valor: Number(despesaForm.valor),
            vencimento: despesaForm.vencimento,
            status: despesaForm.status || 'PENDENTE',
            categoriaFinanceiraId: despesaForm.categoriaFinanceiraId || undefined,
            fornecedor: despesaForm.fornecedor || undefined,
            observacoes: despesaForm.observacoes || undefined,
          }),
        }
      );
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        throw new Error(e.error || 'Erro ao salvar despesa pendente.');
      }
      toast(despesaEditando ? 'Despesa pendente atualizada.' : 'Despesa pendente criada.', 'ok');
      setDespesaOpen(false);
      carregar();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Erro ao salvar despesa pendente.', 'err');
    } finally {
      setSalvandoDespesa(false);
    }
  };

  const registrarPagamento = async (dataPagamento: string, comprovante: string) => {
    if (!pagando) return;
    const res = await fetch(`/api/financeiro/despesas-pendentes/${pagando.id}/pagar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataPagamento, comprovante }),
    });
    if (!res.ok) {
      const e = await res.json().catch(() => ({}));
      throw new Error(e.error || 'Erro ao registrar o pagamento.');
    }
    toast('Pagamento registrado e lançado no caixa.', 'ok');
    setPagando(null);
    carregar();
  };

  const cancelarDespesa = (item: DespesaPendente) => {
    confirm(`Cancelar a despesa "${item.descricao}"?`, async () => {
      const res = await fetch(`/api/financeiro/despesas-pendentes/${item.id}`, { method: 'DELETE' });
      if (res.ok) {
        toast('Despesa cancelada.', 'ok');
        carregar();
      } else {
        toast('Erro ao cancelar despesa.', 'err');
      }
    }, { title: 'Cancelar despesa', danger: true });
  };

  const openOrcamento = (item?: OrcamentoItem) => {
    setOrcamentoForm({
      congregacaoId: item?.congregacaoId || congregacaoPadrao,
      categoriaFinanceiraId: item?.categoriaFinanceiraId || '',
      anoMes: item?.anoMes || data?.periodo.mes || '',
      valorPrevisto: item ? String(item.valorPrevisto) : '',
    });
    setOrcamentoOpen(true);
  };

  const salvarOrcamento = async () => {
    if (!orcamentoForm.categoriaFinanceiraId || !orcamentoForm.anoMes) {
      toast('Selecione a categoria e o mês.', 'warn');
      return;
    }
    setSalvandoOrcamento(true);
    try {
      const congregacaoId = orcamentoForm.congregacaoId || congregacaoPadrao;
      const res = await fetch('/api/financeiro/orcamentos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          organizacaoId: data?.escopo.isMaster ? organizacaoDaCongregacao(congregacaoId) : undefined,
          congregacaoId,
          categoriaFinanceiraId: orcamentoForm.categoriaFinanceiraId,
          anoMes: orcamentoForm.anoMes,
          valorPrevisto: Number(orcamentoForm.valorPrevisto || 0),
        }),
      });
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        throw new Error(e.error || 'Erro ao salvar orçamento.');
      }
      toast('Orçamento salvo.', 'ok');
      setOrcamentoOpen(false);
      carregar();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Erro ao salvar orçamento.', 'err');
    } finally {
      setSalvandoOrcamento(false);
    }
  };

  const excluirOrcamento = (item: OrcamentoItem) => {
    confirm(`Remover o orçamento de ${item.categoriaNome} em ${item.anoMes}?`, async () => {
      const res = await fetch(`/api/financeiro/orcamentos/${item.id}`, { method: 'DELETE' });
      if (res.ok) {
        toast('Orçamento removido.', 'ok');
        carregar();
      } else {
        toast('Erro ao remover orçamento.', 'err');
      }
    }, { title: 'Remover orçamento', danger: true });
  };

  const configFields: ModalField[] = [
    ...(multiOrg
      ? [{
          name: 'organizacaoId',
          label: 'Organização',
          type: 'select' as const,
          value: configForm.organizacaoId,
          required: true,
          options: orgs.map((o) => ({ value: o.id, label: o.nome })),
        }]
      : []),
    { name: 'fundoReservaMetaMeses', label: 'Meta de reserva (meses)', type: 'number', min: 0, max: 60, step: 1 },
    { name: 'fundoReservaAtual', label: 'Fundo de reserva atual (R$)', type: 'number', min: 0, step: 0.01 },
    { name: 'despesaFixaMensal', label: 'Despesa fixa mensal (R$)', type: 'number', min: 0, step: 0.01 },
    { name: 'mesesHistorico', label: 'Meses de histórico', type: 'number', min: 3, max: 24, step: 1 },
    { name: 'cnpj', label: 'CNPJ (usado como fonte pagadora no informe de rendimentos)', type: 'text', placeholder: '00.000.000/0000-00', full: true },
    { name: 'valorAlcadaAprovacao', label: 'Alçada de aprovação (R$) — despesas acima deste valor precisam de aprovação; vazio = sem alçada', type: 'number', min: 0, step: 0.01, full: true },
    ...(isMaster ? [
      { name: 'percentualRepasse', label: 'Repasse à sede (%) — vazio = sem repasse', type: 'number' as const, min: 0, max: 100, step: 0.01 },
      {
        name: 'baseRepasse',
        label: 'Base do repasse',
        type: 'select' as const,
        options: [
          { value: 'DIZIMO', label: 'Dízimos' },
          { value: 'DIZIMO_OFERTA', label: 'Dízimos + ofertas' },
          { value: 'TOTAL_ENTRADAS', label: 'Total de entradas' },
        ],
      },
    ] : []),
  ];

  const despesaFields: ModalField[] = [
    ...(congregacoes.length > 1
      ? [{
          name: 'congregacaoId',
          label: 'Congregação',
          type: 'select' as const,
          value: despesaForm.congregacaoId,
          required: true,
          options: congregacoes.map((c) => ({ value: c.id, label: c.nome })),
        }]
      : []),
    { name: 'descricao', label: 'Descrição', value: despesaForm.descricao, required: true, full: true },
    { name: 'valor', label: 'Valor (R$)', type: 'number', min: 0.01, step: 0.01 },
    { name: 'vencimento', label: 'Vencimento', type: 'date' },
    {
      name: 'categoriaFinanceiraId',
      label: 'Categoria',
      type: 'select',
      options: [{ value: '', label: 'Sem categoria' }, ...categorias.filter((c) => c.genero === 'SAIDA').map((c) => ({ value: c.id, label: c.nome }))],
      full: true,
    },
    { name: 'fornecedor', label: 'Fornecedor', value: despesaForm.fornecedor },
    {
      name: 'status',
      label: 'Situação',
      type: 'select',
      options: [
        { value: 'PENDENTE', label: 'Pendente' },
        { value: 'CANCELADA', label: 'Cancelada' },
      ],
    },
    { name: 'observacoes', label: 'Observações', type: 'textarea', value: despesaForm.observacoes, full: true },
  ];

  const orcamentoFields: ModalField[] = [
    ...(congregacoes.length > 1
      ? [{
          name: 'congregacaoId',
          label: 'Congregação',
          type: 'select' as const,
          value: orcamentoForm.congregacaoId,
          required: true,
          options: congregacoes.map((c) => ({ value: c.id, label: c.nome })),
        }]
      : []),
    {
      name: 'categoriaFinanceiraId',
      label: 'Categoria',
      type: 'select',
      required: true,
      options: [{ value: '', label: 'Selecione...' }, ...categorias.filter((c) => c.genero === 'SAIDA').map((c) => ({ value: c.id, label: c.nome }))],
    },
    { name: 'anoMes', label: 'Mês (AAAA-MM)', required: true },
    { name: 'valorPrevisto', label: 'Valor previsto (R$)', type: 'number', min: 0, step: 0.01 },
  ];

  const onChange =
    (setter: Dispatch<SetStateAction<Record<string, string>>>) =>
    (name: string, value: string | number | boolean) =>
      setter((prev) => ({ ...prev, [name]: String(value) }));

  if (loading) {
    return <div className={styles.state}>Calculando saúde financeira...</div>;
  }

  if (erro || !data || !saude || !score) {
    return (
      <div className={styles.state}>
        <AlertTriangle size={22} />
        <p>{erro || 'Dados indisponíveis.'}</p>
        <Button size="sm" variant="secondary" onClick={carregar}>Tentar novamente</Button>
      </div>
    );
  }

  const projecao = saude.projecao;
  const pendencias = saude.pendencias;

  return (
    <div className={styles.wrap}>
      <div className={styles.head}>
        <div>
          <h2 className={styles.title}>Saúde financeira</h2>
          <p className={styles.subtitle}>{data.periodo.label} · regime de caixa · dados do livro-razão</p>
        </div>
        <div className={styles.headActions}>
          <Button size="sm" variant="secondary" icon={<Settings2 size={15} />} onClick={openConfig}>Configurar metas</Button>
          <Button size="sm" icon={<Plus size={15} />} onClick={() => openNovaDespesa()}>Despesa pendente</Button>
        </div>
      </div>

      <div className={styles.scoreCard}>
        <div className={styles.scoreRing}>
          <Gauge size={18} />
          <strong>{score.total}</strong>
          <span>/100</span>
        </div>
        <div className={styles.scoreInfo}>
          <div className={styles.scoreTop}>
            <h3>{score.nivelLabel}</h3>
            <Badge variant={nivelBadge(score.nivel)}>{score.nivelLabel}</Badge>
          </div>
          <p>
            Resultado {money(saude.kpis.resultado)} no mês · saldo acumulado {money(data.saldoAcumulado)} ·
            reserva {saude.reserva.mesesCobertos === null ? 'sem base de despesa' : `${saude.reserva.mesesCobertos} mês(es)`}.
          </p>
          <Progress value={score.total} tone={score.nivel === 'SAUDAVEL' ? 'success' : score.nivel === 'CRITICO' ? 'danger' : 'gold'} />
        </div>
      </div>

      <KpiGrid>
        <KpiCard label="Receitas do mês" value={money(saude.kpis.receitas)} icon={<TrendingUp size={20} />} />
        <KpiCard label="Despesas do mês" value={money(saude.kpis.despesas)} icon={<TrendingDown size={20} />} />
        <KpiCard label="Previsão de fechamento" value={money(saude.fechamentoMes.resultadoEstimado)} icon={<Target size={20} />} detail={<small>{saude.fechamentoMes.diasDecorridos}/{saude.fechamentoMes.diasNoMes} dias</small>} />
        <KpiCard label="Fundo de reserva" value={money(saude.reserva.atual)} icon={<PiggyBank size={20} />} detail={<small>meta {saude.reserva.metaMeses} mês(es)</small>} />
        <KpiCard label="Saldo acumulado" value={money(data.saldoAcumulado)} icon={<Wallet size={20} />} />
        <KpiCard label="Despesas pendentes" value={money(pendencias.valorTotal)} icon={<CalendarClock size={20} />} detail={<small>{pendencias.quantidade} em aberto · {pendencias.vencidasQuantidade} vencida(s)</small>} />
      </KpiGrid>

      <FechamentoMensalPanel f={data.fechamento} />

      <div className={styles.grid2}>
        <Panel title="Como o score foi calculado" bodyClassName={styles.panelBody}>
          <ul className={styles.criterios}>
            {score.criterios.map((c) => (
              <li key={c.chave} className={styles.criterio}>
                <span className={styles.statusDot} data-status={c.status} />
                <div className={styles.criterioText}>
                  <div className={styles.criterioTop}>
                    <strong>{c.titulo}</strong>
                    <span>{c.pontos}/{c.peso}</span>
                  </div>
                  <span className={styles.criterioValor}>{c.valorFormatado}</span>
                  <small>{c.explicacao}</small>
                </div>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel title="Projeção dos próximos meses" bodyClassName={styles.panelBody}>
          <ChartBars
            data={projecao.meses.slice(0, 6).map((m) => ({ label: m.label, value: m.receitaEstimada, value2: m.despesaEstimada }))}
            formatValue={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(Math.round(v)))}
            formatValue2={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(Math.round(v)))}
            legend={{ primary: 'Receita estimada', secondary: 'Despesa estimada' }}
          />
          <table className={styles.miniTable}>
            <thead><tr><th>Mês</th><th>Receita</th><th>Despesa</th><th>Saldo projetado</th></tr></thead>
            <tbody>
              {projecao.meses.slice(0, 6).map((m) => (
                <tr key={m.mes}>
                  <td>{m.label}</td>
                  <td>{money(m.receitaEstimada)}</td>
                  <td>{money(m.despesaEstimada)}</td>
                  <td className={m.saldoProjetado < 0 ? styles.negativo : styles.positivo}>{money(m.saldoProjetado)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className={styles.aviso}>{projecao.aviso}</p>
        </Panel>
      </div>

      <div className={styles.grid2}>
        <Panel
          title={`Orçamento por categoria · ${data.orcamento.mes}`}
          actions={<Button size="xs" variant="secondary" icon={<Plus size={13} />} onClick={() => openOrcamento()}>Definir orçamento</Button>}
          bodyClassName={styles.panelBody}
        >
          {data.orcamento.itens.length === 0 ? (
            <p className={styles.vazio}>Nenhum orçamento definido para o mês. Defina metas por categoria para acompanhar o realizado.</p>
          ) : (
            <div className={styles.lista}>
              {data.orcamento.itens.map((i) => (
                <div key={i.id} className={styles.orcamentoItem}>
                  <div className={styles.orcamentoTop}>
                    <div>
                      <strong>{i.categoriaNome}</strong>
                      {i.congregacaoNome && congregacoes.length > 1 && <small>{i.congregacaoNome}</small>}
                    </div>
                    <div className={styles.orcamentoAcoes}>
                      <Badge variant={i.excedido ? 'err' : 'ok'}>
                        {i.percentual === null ? 'sem previsto' : `${i.percentual}%`}
                      </Badge>
                      <button type="button" className={styles.linkBtn} onClick={() => openOrcamento(i)}>Editar</button>
                      <button type="button" className={styles.linkBtnDanger} onClick={() => excluirOrcamento(i)}>Remover</button>
                    </div>
                  </div>
                  <Progress value={Math.min(100, i.percentual ?? 0)} tone={i.excedido ? 'danger' : 'gold'} />
                  <span className={styles.orcamentoValores}>{money(i.realizado)} de {money(i.valorPrevisto)}</span>
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel
          title="Despesas pendentes"
          actions={<Button size="xs" variant="secondary" icon={<Plus size={13} />} onClick={() => openNovaDespesa()}>Nova</Button>}
          bodyClassName={styles.panelBody}
        >
          {despesas.length === 0 ? (
            <p className={styles.vazio}>Nenhuma despesa pendente. Use esta lista para acompanhar vencimentos e evitar atrasos.</p>
          ) : (
            <div className={styles.lista}>
              {despesas.map((d) => (
                <div key={d.id} className={styles.despesaItem}>
                  <div className={styles.despesaInfo}>
                    <strong>{d.descricao}</strong>
                    <small>
                      {new Date(d.vencimento).toLocaleDateString('pt-BR')}
                      {d.categoriaFinanceira ? ` · ${d.categoriaFinanceira.nome}` : ''}
                      {vencida(d.vencimento) ? ' · vencida' : ''}
                      {d.status === 'REJEITADA' && d.motivoRejeicao ? ` · motivo: ${d.motivoRejeicao}` : ''}
                    </small>
                  </div>
                  <div className={styles.despesaAcoes}>
                    <span className={styles.valor}>{money(d.valor)}</span>
                    <Badge variant={(STATUS_DESPESA[d.status] ?? STATUS_DESPESA.PENDENTE).variant}>
                      {(STATUS_DESPESA[d.status] ?? { label: d.status }).label}
                    </Badge>
                    <button type="button" className={styles.linkBtn} onClick={() => openNovaDespesa(d)}>Editar</button>
                    {(d.status === 'PENDENTE' || d.status === 'APROVADA') && (
                      <Button size="xs" variant="secondary" icon={<CheckCircle2 size={12} />} onClick={() => setPagando(d)}>Pagar</Button>
                    )}
                    <Button size="xs" variant="danger" onClick={() => cancelarDespesa(d)}>Cancelar</Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>

      {data.comparativoCongregacoes.length > 0 && (
        <Panel title="Comparativo por congregação" bodyClassName={styles.panelBody}>
          <table className={styles.miniTable}>
            <thead><tr><th>Congregação</th><th>Receitas</th><th>Despesas</th><th>Resultado</th></tr></thead>
            <tbody>
              {data.comparativoCongregacoes.map((c) => (
                <tr key={c.congregacaoId}>
                  <td>{c.nome}</td>
                  <td>{money(c.receitas)}</td>
                  <td>{money(c.despesas)}</td>
                  <td className={c.resultado < 0 ? styles.negativo : styles.positivo}>{money(c.resultado)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}

      <p className={styles.rodape}>
        Estimativas calculadas em {new Date(saude.geradoEm).toLocaleString('pt-BR')} · dados de {saude.origemDados}.
        Projeções não substituem o fechamento contábil.
      </p>

      <Modal
        open={configOpen}
        title="Configurar metas financeiras"
        description="A reserva é informada manualmente; a despesa fixa mensal alimenta o indicador de cobertura."
        fields={configFields}
        values={configForm}
        onChange={(name, value) => onChange(setConfigForm)(name, name === 'cnpj' ? mascararCnpj(String(value)) : value)}
        onClose={() => setConfigOpen(false)}
        onSave={salvarConfig}
        saveLabel={salvandoConfig ? 'Salvando...' : 'Salvar metas'}
        saveDisabled={salvandoConfig}
      />

      <Modal
        open={despesaOpen}
        title={despesaEditando ? 'Editar despesa pendente' : 'Nova despesa pendente'}
        description="Despesas pendentes entram no score pelos vencimentos e pelo valor em aberto."
        fields={despesaFields}
        values={despesaForm}
        onChange={onChange(setDespesaForm)}
        onClose={() => setDespesaOpen(false)}
        onSave={salvarDespesa}
        saveLabel={salvandoDespesa ? 'Salvando...' : 'Salvar despesa'}
        saveDisabled={salvandoDespesa}
      />

      <PagamentoDespesaModal
        open={!!pagando}
        descricao={pagando?.descricao || ''}
        valor={pagando?.valor || 0}
        organizacaoId={(pagando?.congregacao?.id && organizacaoDaCongregacao(pagando.congregacao.id)) || orgAtualId || orgs[0]?.id || ''}
        onClose={() => setPagando(null)}
        onConfirmar={registrarPagamento}
      />

      <Modal
        open={orcamentoOpen}
        title="Definir orçamento por categoria"
        description="O realizado vem das saídas do livro-razão com a categoria detalhada."
        fields={orcamentoFields}
        values={orcamentoForm}
        onChange={onChange(setOrcamentoForm)}
        onClose={() => setOrcamentoOpen(false)}
        onSave={salvarOrcamento}
        saveLabel={salvandoOrcamento ? 'Salvando...' : 'Salvar orçamento'}
        saveDisabled={salvandoOrcamento}
      />
    </div>
  );
}
