'use client';

import { useEffect, useState, useCallback } from 'react';
import { Plus, Pencil, Trash2, DollarSign, TrendingUp, TrendingDown, Wallet, FileText, Receipt } from 'lucide-react';
import PageHead from '@/components/ui/PageHead';
import Button from '@/components/ui/Button';
import Badge from '@/components/ui/Badge';
import Modal, { ModalField } from '@/components/ui/Modal';
import EmptyState from '@/components/ui/EmptyState';
import SearchBar from '@/components/ui/SearchBar';
import { KpiCard, KpiGrid, TableWrap } from '@/components/ui/KpiCard';
import ChartBars from '@/components/ui/ChartBars';
import Tabs from '@/components/ui/Tabs';
import { useToast } from '@/components/ui/Toast';
import CategoriasManager from '@/components/admin/CategoriasManager';
import SaudeFinanceiraPanel from '@/components/admin/financeiro/SaudeFinanceiraPanel';
import FechamentoMensal from '@/components/admin/financeiro/FechamentoMensal';
import PlanoContas from '@/components/admin/financeiro/PlanoContas';
import AprovacaoDespesas from '@/components/admin/financeiro/AprovacaoDespesas';
import RecibosEmitidos from '@/components/admin/financeiro/RecibosEmitidos';
import EmitirReciboModal from '@/components/admin/financeiro/EmitirReciboModal';
import RepassesSede from '@/components/admin/financeiro/RepassesSede';
import PrebendaPanel from '@/components/admin/financeiro/PrebendaPanel';
import RelatoriosContabeis from '@/components/admin/financeiro/RelatoriosContabeis';
import ConsultorFinanceiro from '@/components/admin/financeiro/ConsultorFinanceiro';
import { useSession } from 'next-auth/react';
import CampanhasManager, { EventoComCampanhas } from '@/components/admin/financeiro/CampanhasManager';
import { Tag } from 'lucide-react';
import { formatarDataBR } from '@/lib/datas';
import styles from '@/components/ui/form.module.css';
import { useOrganizacoes } from '@/hooks/useOrganizacoes';

interface Lancamento {
  id: string;
  descricao: string;
  valor: string | number;
  quando: string;
  generoMovimentacao: string;
  categoria: string;
  fornecedor: string | null;
  responsavel: string | null;
  observacoes: string | null;
  congregacao?: { id: string; nome: string } | null;
  campanhaId?: string | null;
  membro?: { id: string; nome: string } | null;
  campanha?: { id: string; nome: string; principal: boolean } | null;
}

const CATEGORIAS = [
  { value: 'DIZIMO', label: 'Dízimo' },
  { value: 'OFERTA', label: 'Oferta' },
  { value: 'DOACAO', label: 'Doação' },
  { value: 'INSCRICAO', label: 'Inscrição' },
  { value: 'DESPESA', label: 'Despesa' },
  { value: 'OUTRO', label: 'Outro' },
];

function money(v: string | number) {
  const n = typeof v === 'string' ? parseFloat(v) : v;
  return (n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function dataBR(iso: string) {
  return formatarDataBR(iso);
}

const CATEGORIA_LABEL: Record<string, string> = {
  DIZIMO: 'Dízimo',
  OFERTA: 'Oferta',
  DOACAO: 'Doação',
  INSCRICAO: 'Inscrição',
  DESPESA: 'Despesa',
  OUTRO: 'Outro',
};

interface RelatorioFinanceiro {
  porMes: { mes: string; label: string; entradas: number; saidas: number }[];
  porCategoria: { categoria: string; entradas: number; saidas: number }[];
}

export default function FinanceiroPage() {
  const { toast, confirm } = useToast();
  const { data: session } = useSession();
  const { orgs, multiOrg } = useOrganizacoes();
  const [lancamentos, setLancamentos] = useState<Lancamento[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editando, setEditando] = useState<Lancamento | null>(null);
  const [catsOpen, setCatsOpen] = useState(false);
  const [reciboDe, setReciboDe] = useState<Lancamento | null>(null);
  const [form, setForm] = useState({
    organizacaoId: '',
    descricao: '',
    valor: '',
    tipo: 'ENTRADA',
    categoria: 'DIZIMO',
    data: '',
    responsavel: '',
    fornecedor: '',
    categoriaFinanceiraId: '',
    observacoes: '',
    eventoId: '',
    campanhaId: '',
  });
  const [cats, setCats] = useState<{ id: string; nome: string; genero: string; ativo?: boolean }[]>([]);
  const [eventos, setEventos] = useState<EventoComCampanhas[]>([]);
  const [eventosLoading, setEventosLoading] = useState(true);
  const [rel, setRel] = useState<RelatorioFinanceiro | null>(null);
  const [aba, setAba] = useState('lancamentos');

  const fetchLancamentos = useCallback(() => {
    fetch('/api/financeiro')
      .then((r) => r.json())
      .then((d) => setLancamentos(Array.isArray(d) ? d : d.lancamentos || []))
      .catch(() => setLancamentos([]))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { fetchLancamentos(); }, [fetchLancamentos]);
  useEffect(() => {
    fetch('/api/financeiro/relatorios?periodo=ano')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setRel(d))
      .catch(() => setRel(null));
  }, []);
  useEffect(() => { fetch('/api/financeiro/categorias').then(r => r.json()).then(d => setCats(Array.isArray(d) ? d : [])).catch(() => {}); }, []);
  const fetchEventos = useCallback(() => {
    setEventosLoading(true);
    fetch('/api/eventos')
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => setEventos(Array.isArray(d) ? d : []))
      .catch(() => setEventos([]))
      .finally(() => setEventosLoading(false));
  }, []);
  useEffect(() => {
    let ativo = true;
    fetch('/api/eventos')
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => { if (ativo) setEventos(Array.isArray(d) ? d : []); })
      .catch(() => { if (ativo) setEventos([]); })
      .finally(() => { if (ativo) setEventosLoading(false); });
    return () => { ativo = false; };
  }, []);

  const entradas = lancamentos.filter((l) => l.generoMovimentacao === 'ENTRADA').reduce((s, l) => s + (typeof l.valor === 'string' ? parseFloat(l.valor) : l.valor), 0);
  const saidas = lancamentos.filter((l) => l.generoMovimentacao === 'SAIDA').reduce((s, l) => s + (typeof l.valor === 'string' ? parseFloat(l.valor) : l.valor), 0);
  const saldo = entradas - saidas;
  const campanhasDoEvento = eventos.find((e) => e.id === form.eventoId)?.campanhas || [];

  const openNovo = () => {
    setEditando(null);
    setForm({ organizacaoId: orgs.length === 1 ? orgs[0].id : '', descricao: '', valor: '', tipo: 'ENTRADA', categoria: 'DIZIMO', data: '', responsavel: '', fornecedor: '', observacoes: '', categoriaFinanceiraId: '', eventoId: '', campanhaId: '' });
    setModalOpen(true);
  };

  const openEditar = (l: Lancamento) => {
    setEditando(l);
    setForm({
      organizacaoId: (l as unknown as { organizacaoId?: string }).organizacaoId || (orgs.length === 1 ? orgs[0].id : ''),
      descricao: l.descricao,
      valor: String(l.valor),
      tipo: l.generoMovimentacao,
      categoria: l.categoria,
      data: l.quando.slice(0, 10),
      responsavel: l.responsavel || '',
      fornecedor: l.fornecedor || '',
      observacoes: l.observacoes || '',
      categoriaFinanceiraId: (l as { categoriaFinanceiraId?: string }).categoriaFinanceiraId || '',
      eventoId: (l as unknown as { eventoId?: string }).eventoId || '',
      campanhaId: l.campanhaId || '',
    });
    setModalOpen(true);
  };

  const salvar = async () => {
    if (!form.descricao.trim() || !form.valor) {
      toast('Preencha descrição e valor.', 'warn');
      return;
    }
    if (form.categoria === 'INSCRICAO' && !editando && !form.eventoId) {
      toast('Lançamentos de inscrição exigem o evento vinculado.', 'warn');
      return;
    }
    const payload = {
      descricao: form.descricao,
      valor: parseFloat(form.valor),
      tipo: form.tipo,
      categoria: form.categoria,
      data: form.data || undefined,
      responsavel: form.responsavel || undefined,
      fornecedor: form.fornecedor || undefined,
      observacoes: form.observacoes || undefined,
      categoriaFinanceiraId: form.categoriaFinanceiraId || undefined,
      eventoId: form.eventoId || undefined,
      campanhaId: form.campanhaId || undefined,
    };

    const res = await fetch(editando ? `/api/financeiro/${editando.id}` : '/api/financeiro', {
      method: editando ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (res.ok) {
      toast(editando ? 'Lançamento atualizado.' : 'Lançamento criado.', 'ok');
      setModalOpen(false);
      fetchLancamentos();
    } else {
      const d = await res.json().catch(() => ({}));
      toast(d.error || 'Erro ao salvar lançamento.', 'err');
    }
  };

  const excluir = (l: Lancamento) => {
    confirm(`Excluir o lançamento "${l.descricao}"?`, async () => {
      const res = await fetch(`/api/financeiro/${l.id}`, { method: 'DELETE' });
      if (res.ok) {
        toast('Lançamento excluído.', 'ok');
        fetchLancamentos();
      } else {
        const d = await res.json().catch(() => ({}));
        toast(d.error || 'Erro ao excluir lançamento.', 'err');
      }
    }, { title: 'Excluir lançamento', danger: true });
  };

  const campos: ModalField[] = [
    ...(multiOrg
      ? [{
          name: 'organizacaoId',
          label: 'Organização',
          type: 'select' as const,
          value: form.organizacaoId,
          required: true,
          options: orgs.map((o) => ({ value: o.id, label: o.nome })),
        }]
      : []),
    { name: 'descricao', label: 'Descrição', value: form.descricao, required: true, full: true },
    { name: 'valor', label: 'Valor (R$)', type: 'number', value: form.valor, required: true, min: 0, step: 0.01 },
    {
      name: 'tipo', label: 'Movimentação', type: 'select', value: form.tipo,
      options: [
        { value: 'ENTRADA', label: 'Entrada' },
        { value: 'SAIDA', label: 'Saída' },
      ],
    },
    { name: 'categoria', label: 'Categoria', type: 'select', value: form.categoria, options: CATEGORIAS },
    {
      name: 'eventoId',
      label: form.categoria === 'INSCRICAO' ? 'Evento (recebimentos por inscrição)' : 'Evento (opcional)',
      type: 'select' as const,
      value: form.eventoId,
      required: form.categoria === 'INSCRICAO' && !editando,
      options: [
        { value: '', label: form.categoria === 'INSCRICAO' ? 'Selecione o evento...' : 'Nenhum' },
        ...eventos.map((e) => ({ value: e.id, label: e.nome })),
      ],
      full: true,
    },
    ...(campanhasDoEvento.length > 0 ? [{
      name: 'campanhaId',
      label: 'Campanha (opcional)',
      type: 'select' as const,
      value: form.campanhaId,
      options: [
        { value: '', label: 'Sem campanha (evento)' },
        ...campanhasDoEvento.map((c) => ({ value: c.id, label: c.principal ? `${c.nome} (principal)` : c.nome })),
      ],
      full: true,
    }] : []),
    { name: 'categoriaFinanceiraId', label: 'Categoria detalhada', type: 'select', value: form.categoriaFinanceiraId, options: [{ value: '', label: 'Nenhuma' }, ...cats.filter(c => c.ativo !== false).map(c => ({ value: c.id, label: c.nome }))], full: true },
    { name: 'data', label: 'Data', type: 'date', value: form.data },
    { name: 'responsavel', label: 'Responsável', value: form.responsavel },
    { name: 'fornecedor', label: 'Fornecedor', value: form.fornecedor },
    { name: 'observacoes', label: 'Observações', type: 'textarea', value: form.observacoes, full: true },
  ];

  const onChange = (name: string, value: string | number | boolean) => {
    setForm((p) => name === 'eventoId'
      ? { ...p, eventoId: String(value), campanhaId: '' }
      : { ...p, [name]: value });
  };

  const filtrados = lancamentos.filter((l) =>
    !search ||
    l.descricao.toLowerCase().includes(search.toLowerCase()) ||
    (l.responsavel || '').toLowerCase().includes(search.toLowerCase()) ||
    l.categoria.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div>
      <PageHead
        title="Financeiro"
        subtitle="Livro-razão único · dízimo, oferta, doação, inscrição, campanhas e despesa"
        actions={aba === 'lancamentos' ? <><Button icon={<Plus size={16} />} onClick={openNovo} size="sm">Novo Lançamento</Button><Button variant="secondary" icon={<Tag size={15} />} onClick={() => setCatsOpen(true)} size="sm">Categorias</Button><a href="/admin/relatorios" style={{ textDecoration: 'none' }}><Button variant="secondary" icon={<FileText size={15} />} size="sm">Relatórios</Button></a></> : undefined}
      />

      <Tabs
        items={[
          { id: 'lancamentos', label: 'Lançamentos' },
          { id: 'campanhas', label: 'Campanhas' },
          { id: 'fechamento', label: 'Fechamento mensal' },
          { id: 'plano', label: 'Plano de contas' },
          { id: 'aprovacoes', label: 'Aprovações' },
          { id: 'recibos', label: 'Recibos' },
          { id: 'repasses', label: 'Repasses' },
          { id: 'prebenda', label: 'Prebenda' },
          { id: 'relatorios-contabeis', label: 'Relatórios contábeis' },
          { id: 'saude', label: 'Saúde e alertas' },
        ]}
        active={aba}
        onChange={setAba}
      />

      {aba === 'campanhas' && (
        <CampanhasManager eventos={eventos} loadingEventos={eventosLoading} onChanged={fetchEventos} />
      )}

      {aba === 'fechamento' && <FechamentoMensal isMaster={session?.user?.role === 'SUPER_ADMIN'} />}

      {aba === 'plano' && <PlanoContas />}

      {aba === 'aprovacoes' && <AprovacaoDespesas isMaster={session?.user?.role === 'SUPER_ADMIN'} />}

      {aba === 'recibos' && <RecibosEmitidos />}

      {aba === 'repasses' && <RepassesSede isMaster={session?.user?.role === 'SUPER_ADMIN'} />}

      {aba === 'prebenda' && <PrebendaPanel isMaster={session?.user?.role === 'SUPER_ADMIN'} />}

      {aba === 'relatorios-contabeis' && <RelatoriosContabeis isMaster={session?.user?.role === 'SUPER_ADMIN'} />}

      {aba === 'saude' && (
        <>
          <ConsultorFinanceiro />
          <SaudeFinanceiraPanel isMaster={session?.user?.role === 'SUPER_ADMIN'} />
        </>
      )}

      {aba === 'lancamentos' && (
        <>
      <KpiGrid>
        <KpiCard label="Receitas" value={money(entradas)} icon={<TrendingUp size={22} />} />
        <KpiCard label="Despesas" value={money(saidas)} icon={<TrendingDown size={22} />} />
        <KpiCard label="Saldo" value={money(saldo)} icon={<Wallet size={22} />} />
      </KpiGrid>

      {rel && (rel.porMes.length > 0 || rel.porCategoria.length > 0) && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1rem', marginTop: '1.5rem' }}>
          <div style={{ padding: '1.25rem', background: 'var(--bg-card)', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
              <h3 style={{ margin: 0, fontSize: '0.95rem', color: 'var(--text-primary)' }}>Entradas × Saídas por mês</h3>
              <span style={{ padding: '0.15rem 0.5rem', borderRadius: '999px', fontSize: '0.65rem', fontWeight: 600, background: 'rgba(200,150,12,0.15)', color: 'var(--color-primary)' }}>Ano atual</span>
            </div>
            <ChartBars
              data={rel.porMes.map((m) => ({ label: m.label, value: m.entradas, value2: m.saidas }))}
              formatValue={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(Math.round(v)))}
              formatValue2={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(Math.round(v)))}
              legend={{ primary: 'Entradas', secondary: 'Saídas' }}
            />
          </div>
          <div style={{ padding: '1.25rem', background: 'var(--bg-card)', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)' }}>
            <h3 style={{ margin: '0 0 0.75rem', fontSize: '0.95rem', color: 'var(--text-primary)' }}>Composição por categoria</h3>
            {rel.porCategoria.length === 0 ? (
              <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                Nenhuma movimentação no período.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                {(() => {
                  const maxCat = Math.max(1, ...rel.porCategoria.map((c) => c.entradas + c.saidas));
                  return rel.porCategoria.map((c) => {
                    const pct = Math.round(((c.entradas + c.saidas) / maxCat) * 100);
                    return (
                      <div key={c.categoria}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', marginBottom: '0.25rem' }}>
                          <strong style={{ color: 'var(--text-primary)' }}>{CATEGORIA_LABEL[c.categoria] ?? c.categoria}</strong>
                          <span style={{ color: 'var(--text-muted)' }}>
                            {c.entradas > 0 && `+${money(c.entradas)}`}
                            {c.entradas > 0 && c.saidas > 0 && ' · '}
                            {c.saidas > 0 && `−${money(c.saidas)}`}
                          </span>
                        </div>
                        <div style={{ height: '8px', borderRadius: '4px', background: 'var(--bg-input)', overflow: 'hidden' }}>
                          <div style={{ width: `${pct}%`, height: '100%', borderRadius: '4px', background: c.entradas >= c.saidas ? 'var(--gradient-gold, var(--color-primary))' : 'var(--color-danger)' }} />
                        </div>
                      </div>
                    );
                  });
                })()}
              </div>
            )}
          </div>
        </div>
      )}

      <div className={styles.toolbar} style={{ marginTop: '1.5rem' }}>
        <SearchBar value={search} onChange={setSearch} placeholder="Buscar lançamento..." />
      </div>

      {loading ? (
        <div className={styles.loadingState}>Carregando lançamentos...</div>
      ) : filtrados.length === 0 ? (
        <EmptyState
          icon={<DollarSign size={30} />}
          title="Nenhum lançamento encontrado"
          message={search ? 'Tente outro termo de busca.' : 'Registre a primeira movimentação financeira.'}
          action={<Button icon={<Plus size={16} />} onClick={openNovo} size="sm">Novo Lançamento</Button>}
        />
      ) : (
        <TableWrap>
          <thead>
            <tr>
              <th>Descrição</th>
              <th>Categoria</th>
              <th>Data</th>
              <th>Responsável</th>
              <th style={{ textAlign: 'right' }}>Valor</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {filtrados.map((l) => {
              const v = typeof l.valor === 'string' ? parseFloat(l.valor) : l.valor;
              const entrada = l.generoMovimentacao === 'ENTRADA';
              return (
                <tr key={l.id}>
                  <td>
                    {l.descricao}
                    {l.campanha && (
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                        Campanha: {l.campanha.nome}
                      </div>
                    )}
                  </td>
                  <td><Badge variant={entrada ? 'ok' : 'err'}>{l.categoria}</Badge></td>
                  <td>{dataBR(l.quando)}</td>
                  <td style={{ color: 'var(--text-muted)' }}>{l.responsavel || '—'}</td>
                  <td style={{ textAlign: 'right', fontWeight: 600, color: entrada ? 'var(--color-success)' : 'var(--color-danger)' }}>
                    {entrada ? '+' : '−'} {money(v)}
                  </td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    {entrada && ['DIZIMO', 'OFERTA', 'DOACAO'].includes(l.categoria) && (
                      <><Button size="sm" variant="secondary" icon={<Receipt size={14} />} onClick={() => setReciboDe(l)}>Emitir recibo</Button>{' '}</>
                    )}
                    <Button size="sm" variant="secondary" icon={<Pencil size={14} />} onClick={() => openEditar(l)}>Editar</Button>{' '}
                    <Button size="sm" variant="danger" icon={<Trash2 size={14} />} onClick={() => excluir(l)}>Excluir</Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </TableWrap>
      )}
        </>
      )}

      <Modal
        open={modalOpen}
        title={editando ? 'Editar Lançamento' : 'Novo Lançamento'}
        description="POST /api/financeiro · livro-razão (EventoFinanceiro) com categoria"
        fields={campos}
        values={form as unknown as Record<string, string | number | boolean>}
        onChange={onChange}
        onClose={() => setModalOpen(false)}
        onSave={salvar}
        saveLabel={editando ? 'Salvar alterações' : 'Criar lançamento'}
      />
      <EmitirReciboModal
        lancamento={reciboDe ? { id: reciboDe.id, descricao: reciboDe.descricao, valor: reciboDe.valor, nomeSugerido: reciboDe.membro?.nome } : null}
        onClose={() => setReciboDe(null)}
      />
      <CategoriasManager open={catsOpen} onClose={() => setCatsOpen(false)} onChanged={fetchLancamentos} />
    </div>
  );
}
