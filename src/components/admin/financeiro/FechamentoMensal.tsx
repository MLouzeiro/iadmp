'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Lock, Unlock, CalendarCheck } from 'lucide-react';
import Button from '@/components/ui/Button';
import Badge from '@/components/ui/Badge';
import Modal from '@/components/ui/Modal';
import EmptyState from '@/components/ui/EmptyState';
import { TableWrap } from '@/components/ui/KpiCard';
import { useToast } from '@/components/ui/Toast';
import { formatarMoeda, lerErro } from './financeiro-comum';
import styles from './fechamento.module.css';

export interface Fechamento {
  id: string;
  organizacaoId: string;
  organizacao?: { id: string; nome: string } | null;
  anoMes: string;
  saldoInicial: number;
  totalEntradas: number;
  totalSaidas: number;
  saldoFinal: number;
  status: 'FECHADO' | 'ABERTO';
  fechadoEm: string | null;
  reabertoEm: string | null;
  motivoReabertura: string | null;
}

interface Props {
  /** SUPER_ADMIN escolhe a organização (igreja); os demais fecham sempre a própria. */
  isMaster?: boolean;
}

const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

function rotuloMes(anoMes: string) {
  const [a, m] = anoMes.split('-');
  return `${MESES[Number(m) - 1] ?? m}/${a}`;
}

export default function FechamentoMensal({ isMaster = false }: Props) {
  const { toast, confirm } = useToast();
  const [ano, setAno] = useState(new Date().getFullYear());
  const [itens, setItens] = useState<Fechamento[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState('');
  const [mes, setMes] = useState('');
  const [orgs, setOrgs] = useState<{ id: string; nome: string }[]>([]);
  const [orgSel, setOrgSel] = useState('');
  const [reabrir, setReabrir] = useState<Fechamento | null>(null);
  const [motivo, setMotivo] = useState('');
  const [motivoErro, setMotivoErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [infoRepasse, setInfoRepasse] = useState('');

  const precisaSeletor = isMaster;
  const orgEfetiva = isMaster ? orgSel : '';

  useEffect(() => {
    if (!precisaSeletor) return;
    fetch('/api/organizacoes')
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => {
        const lista = Array.isArray(d) ? d : [];
        setOrgs(lista);
        if (lista.length === 1) setOrgSel(lista[0].id);
      })
      .catch(() => setOrgs([]));
  }, [precisaSeletor]);

  const carregar = useCallback(() => {
    setLoading(true);
    setErro('');
    fetch(`/api/financeiro/fechamentos?ano=${ano}`)
      .then(async (r) => {
        if (!r.ok) throw new Error(await lerErro(r, 'Erro ao carregar fechamentos.'));
        return r.json();
      })
      .then((d) => setItens(Array.isArray(d) ? d : []))
      .catch((e: Error) => { setItens([]); setErro(e.message || 'Erro ao carregar fechamentos.'); })
      .finally(() => setLoading(false));
  }, [ano]);

  useEffect(() => { carregar(); }, [carregar]);

  const visiveis = useMemo(
    () => itens
      .filter((i) => !orgEfetiva || i.organizacaoId === orgEfetiva)
      .sort((a, b) => b.anoMes.localeCompare(a.anoMes)),
    [itens, orgEfetiva],
  );

  const ultimoFechado = visiveis.find((i) => i.status === 'FECHADO') ?? null;

  const fecharMes = () => {
    if (!mes) { toast('Selecione o mês a fechar.', 'warn'); return; }
    if (precisaSeletor && !orgEfetiva) { toast('Selecione a igreja (organização).', 'warn'); return; }
    confirm(
      `Fechar ${rotuloMes(mes)}? Após fechar, lançamentos deste mês não poderão ser criados, editados ou excluídos.`,
      async () => {
        const body: Record<string, string> = { anoMes: mes };
        if (orgEfetiva) body.organizacaoId = orgEfetiva;
        const res = await fetch('/api/financeiro/fechamentos', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        if (res.ok) {
          const d = await res.json().catch(() => null) as { repasse?: { valor?: number } | null; repasseMotivo?: string | null } | null;
          toast('Mês fechado.', 'ok');
          setInfoRepasse(d?.repasse
            ? `Repasse à sede gerado: ${formatarMoeda(d.repasse.valor ?? 0)}`
            : (d?.repasseMotivo || ''));
          setMes('');
          carregar();
        } else {
          toast(await lerErro(res, 'Erro ao fechar o mês.'), 'err');
        }
      },
      { title: 'Fechar mês' },
    );
  };

  const abrirReabertura = (f: Fechamento) => {
    setReabrir(f);
    setMotivo('');
    setMotivoErro('');
  };

  const confirmarReabertura = async () => {
    if (!reabrir) return;
    if (motivo.trim().length < 10) {
      setMotivoErro('Informe o motivo com pelo menos 10 caracteres.');
      return;
    }
    setEnviando(true);
    try {
      const res = await fetch(`/api/financeiro/fechamentos/${reabrir.id}/reabrir`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ motivo: motivo.trim() }),
      });
      if (res.ok) {
        toast('Mês reaberto.', 'ok');
        setReabrir(null);
        carregar();
      } else {
        setMotivoErro(await lerErro(res, 'Erro ao reabrir o mês.'));
      }
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div>
      <p className={styles.hint}>
        O fechamento congela os lançamentos do mês e leva o saldo final para o mês seguinte.
        Os meses devem ser fechados em ordem.
      </p>

      <div className={styles.toolbar}>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="fech-ano">Ano</label>
          <select id="fech-ano" className={styles.input} value={ano} onChange={(e) => setAno(Number(e.target.value))}>
            {Array.from({ length: 6 }, (_, i) => new Date().getFullYear() - i).map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
        </div>
        {precisaSeletor && (
          <div className={styles.field}>
            <label className={styles.label} htmlFor="fech-org">Igreja</label>
            <select id="fech-org" className={styles.input} value={orgSel} onChange={(e) => setOrgSel(e.target.value)}>
              <option value="">Selecione...</option>
              {orgs.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}
            </select>
          </div>
        )}
        <span className={styles.spacer} />
        <div className={styles.field}>
          <label className={styles.label} htmlFor="fech-mes">Mês a fechar</label>
          <input id="fech-mes" type="month" className={styles.input} value={mes} onChange={(e) => setMes(e.target.value)} />
        </div>
        <Button icon={<Lock size={15} />} onClick={fecharMes}>Fechar mês</Button>
      </div>

      {infoRepasse && <p className={styles.hint} role="status">{infoRepasse}</p>}
      {erro && <p className={styles.error} role="alert">{erro}</p>}

      {loading ? (
        <div>Carregando fechamentos...</div>
      ) : visiveis.length === 0 ? (
        <EmptyState
          icon={<CalendarCheck size={30} />}
          title="Nenhum fechamento encontrado"
          message={`Nenhum mês foi fechado em ${ano}.`}
        />
      ) : (
        <TableWrap>
          <thead>
            <tr>
              <th>Mês</th>
              {precisaSeletor && <th>Igreja</th>}
              <th className={styles.right}>Saldo inicial</th>
              <th className={styles.right}>Entradas</th>
              <th className={styles.right}>Saídas</th>
              <th className={styles.right}>Saldo final</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {visiveis.map((f) => (
              <tr key={f.id}>
                <td>{rotuloMes(f.anoMes)}</td>
                {precisaSeletor && <td>{f.organizacao?.nome ?? '—'}</td>}
                <td className={styles.right}>{formatarMoeda(f.saldoInicial)}</td>
                <td className={styles.right}>{formatarMoeda(f.totalEntradas)}</td>
                <td className={styles.right}>{formatarMoeda(f.totalSaidas)}</td>
                <td className={styles.right}><strong>{formatarMoeda(f.saldoFinal)}</strong></td>
                <td>
                  {f.status === 'FECHADO'
                    ? <Badge variant="ok">Fechado</Badge>
                    : <Badge variant="warn">Reaberto</Badge>}
                  {f.motivoReabertura && (
                    <div className={styles.muted}>Motivo: {f.motivoReabertura}</div>
                  )}
                </td>
                <td className={styles.right}>
                  {ultimoFechado?.id === f.id && (
                    <Button size="sm" variant="secondary" icon={<Unlock size={14} />} onClick={() => abrirReabertura(f)}>
                      Reabrir
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}

      <Modal
        open={!!reabrir}
        title={reabrir ? `Reabrir ${rotuloMes(reabrir.anoMes)}` : 'Reabrir mês'}
        description="A reabertura é registrada na auditoria. Informe o motivo."
        onClose={() => setReabrir(null)}
        onSave={confirmarReabertura}
        saveLabel={enviando ? 'Reabrindo...' : 'Reabrir mês'}
        saveDisabled={enviando}
        size="sm"
      >
        <label className={styles.label} htmlFor="fech-motivo">Motivo da reabertura (mín. 10 caracteres)</label>
        <textarea
          id="fech-motivo"
          className={styles.textarea}
          value={motivo}
          onChange={(e) => { setMotivo(e.target.value); setMotivoErro(''); }}
        />
        {motivoErro && <p className={styles.formError} role="alert">{motivoErro}</p>}
      </Modal>
    </div>
  );
}
