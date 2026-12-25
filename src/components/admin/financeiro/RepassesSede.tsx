'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { HandCoins, Wallet } from 'lucide-react';
import Button from '@/components/ui/Button';
import Badge from '@/components/ui/Badge';
import Modal from '@/components/ui/Modal';
import EmptyState from '@/components/ui/EmptyState';
import UploadField from '@/components/ui/UploadField';
import { TableWrap } from '@/components/ui/KpiCard';
import { useToast } from '@/components/ui/Toast';
import { formatarMoeda, lerErro } from './financeiro-comum';
import styles from './fechamento.module.css';

export interface Repasse {
  id: string;
  organizacaoId: string;
  sedeId: string;
  organizacao?: { id: string; nome: string } | null;
  sede?: { id: string; nome: string } | null;
  anoMes: string;
  baseTipo: 'DIZIMO' | 'DIZIMO_OFERTA' | 'TOTAL_ENTRADAS';
  base: number;
  percentual: number;
  valor: number;
  status: 'PENDENTE' | 'PAGO';
  pagoEm: string | null;
  comprovante: string | null;
}

interface Props {
  /** SUPER_ADMIN escolhe a organização; os demais veem o que a própria igreja envia (ou recebe, se for a sede). */
  isMaster?: boolean;
}

const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const BASE_LABEL: Record<string, string> = {
  DIZIMO: 'Dízimos',
  DIZIMO_OFERTA: 'Dízimos + ofertas',
  TOTAL_ENTRADAS: 'Total de entradas',
};

function rotuloMes(anoMes: string) {
  const [a, m] = anoMes.split('-');
  return `${MESES[Number(m) - 1] ?? m}/${a}`;
}

function hoje() {
  return new Date().toISOString().slice(0, 10);
}

function somar(itens: Repasse[], status: Repasse['status']) {
  const total = itens.filter((i) => i.status === status).reduce((s, i) => s + (Number(i.valor) || 0), 0);
  return Math.round(total * 100) / 100;
}

export default function RepassesSede({ isMaster = false }: Props) {
  const { toast } = useToast();
  const [orgs, setOrgs] = useState<{ id: string; nome: string }[]>([]);
  const [orgSel, setOrgSel] = useState('');
  const [filtroMes, setFiltroMes] = useState('');
  const [filtroStatus, setFiltroStatus] = useState('');
  const [itens, setItens] = useState<Repasse[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState('');
  const [mesGerar, setMesGerar] = useState('');
  const [gerando, setGerando] = useState(false);
  const [erroGerar, setErroGerar] = useState('');
  const [pagando, setPagando] = useState<Repasse | null>(null);
  const [dataPag, setDataPag] = useState(hoje());
  const [comprovante, setComprovante] = useState('');
  const [erroPag, setErroPag] = useState('');
  const [enviando, setEnviando] = useState(false);

  const orgId = isMaster ? orgSel : '';

  useEffect(() => {
    fetch('/api/organizacoes')
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => {
        const lista = Array.isArray(d) ? d : d?.organizacoes || [];
        setOrgs(lista);
      })
      .catch(() => setOrgs([]));
  }, []);

  const carregar = useCallback(async () => {
    setLoading(true);
    setErro('');
    try {
      const p = new URLSearchParams();
      if (filtroMes) p.set('anoMes', filtroMes);
      if (filtroStatus) p.set('status', filtroStatus);
      if (orgId) p.set('organizacaoId', orgId);
      const q = p.toString();
      const res = await fetch(`/api/financeiro/repasses${q ? `?${q}` : ''}`);
      if (!res.ok) throw new Error(await lerErro(res, 'Erro ao carregar os repasses.'));
      const d = await res.json();
      setItens(Array.isArray(d) ? d : []);
    } catch (e) {
      setItens([]);
      setErro(e instanceof Error ? e.message : 'Erro ao carregar os repasses.');
    } finally {
      setLoading(false);
    }
  }, [filtroMes, filtroStatus, orgId]);

  useEffect(() => { void carregar(); }, [carregar]);

  const totalPendente = useMemo(() => somar(itens, 'PENDENTE'), [itens]);
  const totalPago = useMemo(() => somar(itens, 'PAGO'), [itens]);
  const minhasOrgs = useMemo(() => new Set(orgs.map((o) => o.id)), [orgs]);

  const gerar = async () => {
    setErroGerar('');
    if (!mesGerar) { setErroGerar('Selecione o mês fechado (AAAA-MM).'); return; }
    if (isMaster && !orgSel) { setErroGerar('Selecione a igreja (organização).'); return; }
    setGerando(true);
    try {
      const body: Record<string, string> = { anoMes: mesGerar };
      if (isMaster && orgSel) body.organizacaoId = orgSel;
      const res = await fetch('/api/financeiro/repasses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        setErroGerar(await lerErro(res, 'Erro ao gerar o repasse.'));
        return;
      }
      toast('Repasse gerado.', 'ok');
      setMesGerar('');
      await carregar();
    } catch {
      setErroGerar('Erro ao gerar o repasse.');
    } finally {
      setGerando(false);
    }
  };

  const abrirPagamento = (r: Repasse) => {
    setPagando(r);
    setDataPag(hoje());
    setComprovante('');
    setErroPag('');
  };

  const confirmarPagamento = async () => {
    if (!pagando) return;
    if (!dataPag) { setErroPag('Informe a data do pagamento.'); return; }
    setEnviando(true);
    setErroPag('');
    try {
      const body: Record<string, string> = { dataPagamento: dataPag };
      if (comprovante) body.comprovante = comprovante;
      const res = await fetch(`/api/financeiro/repasses/${pagando.id}/pagar`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        setErroPag(await lerErro(res, 'Erro ao registrar o pagamento.'));
        return;
      }
      toast('Repasse pago.', 'ok');
      setPagando(null);
      await carregar();
    } catch {
      setErroPag('Erro ao registrar o pagamento.');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div>
      <p className={styles.hint}>
        O repasse é calculado sobre o mês já fechado, conforme o percentual configurado pelo administrador.
        Ao pagar, a saída é lançada na igreja e a entrada na sede.
      </p>

      <div className={styles.toolbar}>
        {isMaster && (
          <div className={styles.field}>
            <label className={styles.label} htmlFor="rep-org">Igreja</label>
            <select id="rep-org" className={styles.input} value={orgSel} onChange={(e) => setOrgSel(e.target.value)}>
              <option value="">Todas</option>
              {orgs.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}
            </select>
          </div>
        )}
        <div className={styles.field}>
          <label className={styles.label} htmlFor="rep-mes">Mês</label>
          <input id="rep-mes" type="month" className={styles.input} value={filtroMes} onChange={(e) => setFiltroMes(e.target.value)} />
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="rep-status">Situação</label>
          <select id="rep-status" className={styles.input} value={filtroStatus} onChange={(e) => setFiltroStatus(e.target.value)}>
            <option value="">Todas</option>
            <option value="PENDENTE">Pendente</option>
            <option value="PAGO">Pago</option>
          </select>
        </div>
        <span className={styles.spacer} />
        <div className={styles.field}>
          <label className={styles.label} htmlFor="rep-gerar">Mês fechado a gerar</label>
          <input id="rep-gerar" type="month" className={styles.input} value={mesGerar} onChange={(e) => setMesGerar(e.target.value)} />
        </div>
        <Button icon={<HandCoins size={15} />} onClick={gerar} disabled={gerando}>
          {gerando ? 'Gerando...' : 'Gerar repasse de um mês fechado'}
        </Button>
      </div>

      {erroGerar && <p className={styles.error} role="alert">{erroGerar}</p>}
      {erro && <p className={styles.error} role="alert">{erro}</p>}

      {loading ? (
        <div>Carregando repasses...</div>
      ) : itens.length === 0 ? (
        <EmptyState
          icon={<Wallet size={30} />}
          title="Nenhum repasse encontrado"
          message="Feche um mês e gere o repasse para acompanhá-lo aqui."
        />
      ) : (
        <TableWrap>
          <thead>
            <tr>
              <th>Mês</th>
              <th>Igreja</th>
              <th>Sede</th>
              <th>Base</th>
              <th className={styles.right}>Valor da base</th>
              <th className={styles.right}>%</th>
              <th className={styles.right}>Repasse</th>
              <th>Situação</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {itens.map((r) => (
              <tr key={r.id}>
                <td>{rotuloMes(r.anoMes)}</td>
                <td>{r.organizacao?.nome ?? '—'}</td>
                <td>{r.sede?.nome ?? '—'}</td>
                <td>{BASE_LABEL[r.baseTipo] ?? r.baseTipo}</td>
                <td className={styles.right}>{formatarMoeda(r.base)}</td>
                <td className={styles.right}>{String(r.percentual).replace('.', ',')}%</td>
                <td className={styles.right}><strong>{formatarMoeda(r.valor)}</strong></td>
                <td>
                  {r.status === 'PAGO' ? <Badge variant="ok">Pago</Badge> : <Badge variant="warn">Pendente</Badge>}
                  {r.pagoEm && <div className={styles.muted}>{r.pagoEm.slice(0, 10).split('-').reverse().join('/')}</div>}
                </td>
                <td className={styles.right}>
                  {r.status === 'PENDENTE' && (isMaster || minhasOrgs.has(r.organizacaoId)) && (
                    <Button size="sm" onClick={() => abrirPagamento(r)}>Pagar</Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={6}><strong>Totais</strong></td>
              <td className={styles.right} colSpan={3}>
                <div>Pendente: <strong>{formatarMoeda(totalPendente)}</strong></div>
                <div>Pago: <strong>{formatarMoeda(totalPago)}</strong></div>
              </td>
            </tr>
          </tfoot>
        </TableWrap>
      )}

      <Modal
        open={!!pagando}
        title="Pagar repasse"
        description={pagando ? `${pagando.organizacao?.nome ?? 'Igreja'} · ${rotuloMes(pagando.anoMes)} · ${formatarMoeda(pagando.valor)}. O pagamento gera uma saída na igreja e uma entrada na sede.` : ''}
        onClose={() => setPagando(null)}
        onSave={confirmarPagamento}
        saveLabel={enviando ? 'Registrando...' : 'Confirmar pagamento'}
        saveDisabled={enviando}
        size="sm"
      >
        <div className={styles.field}>
          <label className={styles.label} htmlFor="rep-data-pag">Data do pagamento</label>
          <input id="rep-data-pag" type="date" className={styles.input} value={dataPag} onChange={(e) => setDataPag(e.target.value)} />
        </div>
        <div className={styles.field}>
          <UploadField
            organizacaoId={pagando?.organizacaoId ?? ''}
            value={comprovante}
            onChange={setComprovante}
            pasta="comprovantes"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            label="Comprovante (opcional): imagem ou PDF"
          />
        </div>
        {erroPag && <p className={styles.formError} role="alert">{erroPag}</p>}
      </Modal>
    </div>
  );
}
