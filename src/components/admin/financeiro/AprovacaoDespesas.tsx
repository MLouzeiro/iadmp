'use client';

import { useCallback, useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { formatarMoeda } from '@/lib/formatar';
import { qs } from './prebenda-comum';
import styles from './prebenda.module.css';

interface Props {
  /** SUPER_ADMIN escolhe a organização (igreja); os demais usam a própria. */
  isMaster?: boolean;
}

interface DespesaAprovacao {
  id: string;
  descricao: string;
  valor: number;
  vencimento: string;
  fornecedor?: string | null;
  comprovante?: string | null;
  categoriaFinanceira?: { id: string; nome: string } | null;
  congregacao?: { id: string; nome: string } | null;
}

async function lerErro(res: Response, padrao: string): Promise<string> {
  const e = await res.json().catch(() => ({}));
  return (e && typeof e.error === 'string' && e.error) || padrao;
}

export default function AprovacaoDespesas({ isMaster = false }: Props) {
  const { toast } = useToast();
  const [orgs, setOrgs] = useState<{ id: string; nome: string }[]>([]);
  const [orgSel, setOrgSel] = useState('');
  const [itens, setItens] = useState<DespesaAprovacao[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState('');
  const [processando, setProcessando] = useState<string | null>(null);
  const [rejeitando, setRejeitando] = useState<DespesaAprovacao | null>(null);
  const [motivo, setMotivo] = useState('');
  const [erroMotivo, setErroMotivo] = useState('');

  const orgId = isMaster ? orgSel : '';

  useEffect(() => {
    if (!isMaster) return;
    fetch('/api/organizacoes')
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => {
        const lista = Array.isArray(d) ? d : [];
        setOrgs(lista);
        if (lista.length === 1) setOrgSel(lista[0].id);
      })
      .catch(() => setOrgs([]));
  }, [isMaster]);

  const carregar = useCallback(async () => {
    setLoading(true);
    setErro('');
    try {
      const res = await fetch(`/api/financeiro/despesas-pendentes${qs({ status: 'AGUARDANDO_APROVACAO', organizacaoId: orgId })}`);
      if (!res.ok) throw new Error(await lerErro(res, 'Erro ao carregar as despesas aguardando aprovação.'));
      const d = await res.json();
      setItens(Array.isArray(d) ? d : []);
    } catch (e) {
      setItens([]);
      setErro(e instanceof Error ? e.message : 'Erro ao carregar as despesas aguardando aprovação.');
    } finally {
      setLoading(false);
    }
  }, [orgId]);

  useEffect(() => { void carregar(); }, [carregar]);

  const decidir = async (item: DespesaAprovacao, decisao: 'APROVAR' | 'REJEITAR', motivoRejeicao?: string) => {
    setProcessando(item.id);
    try {
      const res = await fetch(`/api/financeiro/despesas-pendentes/${item.id}/aprovar${qs({ organizacaoId: orgId })}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decisao, ...(motivoRejeicao ? { motivo: motivoRejeicao } : {}) }),
      });
      if (!res.ok) {
        toast(await lerErro(res, 'Erro ao registrar a decisão.'), 'err');
        if (res.status === 409) void carregar();
        return false;
      }
      toast(decisao === 'APROVAR' ? 'Despesa aprovada.' : 'Despesa rejeitada.', 'ok');
      await carregar();
      return true;
    } catch {
      toast('Erro ao registrar a decisão.', 'err');
      return false;
    } finally {
      setProcessando(null);
    }
  };

  const abrirRejeicao = (item: DespesaAprovacao) => {
    setRejeitando(item);
    setMotivo('');
    setErroMotivo('');
  };

  const confirmarRejeicao = async () => {
    if (!rejeitando) return;
    if (!motivo.trim()) {
      setErroMotivo('Informe o motivo da rejeição.');
      return;
    }
    const ok = await decidir(rejeitando, 'REJEITAR', motivo.trim());
    if (ok) setRejeitando(null);
  };

  return (
    <div>
      <p className={styles.hint}>
        Despesas acima da alçada de aprovação aguardam a decisão de um aprovador. Quem solicitou a despesa não pode aprová-la.
      </p>

      {isMaster && (
        <div className={styles.row}>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="aprovacao-org">Igreja</label>
            <select id="aprovacao-org" className={styles.input} value={orgSel} onChange={(e) => setOrgSel(e.target.value)}>
              <option value="">Todas</option>
              {orgs.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}
            </select>
          </div>
        </div>
      )}

      <section className={styles.secao}>
        <div className={styles.secaoHead}>
          <h3 className={styles.titulo}>Aguardando aprovação</h3>
        </div>

        {loading && <p className={styles.muted}>Carregando...</p>}
        {!loading && erro && (
          <div>
            <p className={styles.error} role="alert">{erro}</p>
            <Button size="sm" variant="secondary" onClick={() => void carregar()}>Tentar novamente</Button>
          </div>
        )}
        {!loading && !erro && itens.length === 0 && (
          <p className={styles.muted}>Nenhuma despesa aguardando aprovação.</p>
        )}
        {!loading && !erro && itens.map((d) => (
          <div key={d.id} className={`${styles.obrigacao} ${styles.obrPendente}`}>
            <div>
              <strong>{d.descricao}</strong>
              <div className={styles.muted}>
                {d.congregacao?.nome ? `${d.congregacao.nome} · ` : ''}
                vence em {new Date(d.vencimento).toLocaleDateString('pt-BR', { timeZone: 'America/Fortaleza' })}
                {d.fornecedor ? ` · ${d.fornecedor}` : ''}
                {d.categoriaFinanceira ? ` · ${d.categoriaFinanceira.nome}` : ''}
                {d.comprovante && (
                  <>
                    {' · '}
                    <a href={d.comprovante} target="_blank" rel="noopener noreferrer">Ver comprovante</a>
                  </>
                )}
              </div>
            </div>
            <div className={styles.actions}>
              <strong>{formatarMoeda(d.valor)}</strong>
              <Button
                size="xs"
                icon={<Check size={12} />}
                disabled={processando === d.id}
                onClick={() => void decidir(d, 'APROVAR')}
              >
                Aprovar
              </Button>
              <Button
                size="xs"
                variant="danger"
                icon={<X size={12} />}
                disabled={processando === d.id}
                onClick={() => abrirRejeicao(d)}
              >
                Rejeitar
              </Button>
            </div>
          </div>
        ))}
      </section>

      <Modal
        open={!!rejeitando}
        title="Rejeitar despesa"
        description={rejeitando ? `${rejeitando.descricao} · ${formatarMoeda(rejeitando.valor)}` : undefined}
        onClose={() => setRejeitando(null)}
        onSave={() => void confirmarRejeicao()}
        saveLabel="Confirmar rejeição"
        saveDisabled={!!processando}
        danger
        size="sm"
      >
        <div className={styles.field}>
          <label className={styles.label} htmlFor="aprovacao-motivo">Motivo da rejeição (obrigatório)</label>
          <textarea
            id="aprovacao-motivo"
            className={styles.textarea}
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
          />
        </div>
        {erroMotivo && <p className={styles.formError} role="alert">{erroMotivo}</p>}
      </Modal>
    </div>
  );
}
