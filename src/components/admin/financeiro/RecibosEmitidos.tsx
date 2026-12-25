'use client';

import { useCallback, useEffect, useState } from 'react';
import { Receipt, Printer, Ban } from 'lucide-react';
import Button from '@/components/ui/Button';
import Badge from '@/components/ui/Badge';
import Modal from '@/components/ui/Modal';
import EmptyState from '@/components/ui/EmptyState';
import { TableWrap } from '@/components/ui/KpiCard';
import { useToast } from '@/components/ui/Toast';
import { formatarMoeda, lerErro } from './financeiro-comum';
import styles from './fechamento.module.css';

export interface ReciboItem {
  id: string;
  numeroFormatado: string;
  contribuinteNome: string;
  valor: number;
  status: 'EMITIDO' | 'CANCELADO';
  motivoCancelamento: string | null;
  createdAt: string;
}

export function abrirImpressaoRecibo(id: string) {
  window.open(`/admin/financeiro/recibos/${id}/imprimir`, '_blank');
}

export default function RecibosEmitidos() {
  const { toast } = useToast();
  const anoAtual = new Date().getFullYear();
  const [ano, setAno] = useState(String(anoAtual));
  const [status, setStatus] = useState('');
  const [itens, setItens] = useState<ReciboItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState('');
  const [cancelando, setCancelando] = useState<ReciboItem | null>(null);
  const [motivo, setMotivo] = useState('');
  const [erroCancel, setErroCancel] = useState('');
  const [enviando, setEnviando] = useState(false);

  const carregar = useCallback(async () => {
    setLoading(true);
    setErro('');
    try {
      const p = new URLSearchParams();
      if (ano) p.set('ano', ano);
      if (status) p.set('status', status);
      const q = p.toString();
      const res = await fetch(`/api/financeiro/recibos${q ? `?${q}` : ''}`);
      if (!res.ok) throw new Error(await lerErro(res, 'Erro ao carregar os recibos.'));
      const d = await res.json();
      setItens(Array.isArray(d) ? d : []);
    } catch (e) {
      setItens([]);
      setErro(e instanceof Error ? e.message : 'Erro ao carregar os recibos.');
    } finally {
      setLoading(false);
    }
  }, [ano, status]);

  useEffect(() => { void carregar(); }, [carregar]);

  const abrirCancelamento = (r: ReciboItem) => {
    setCancelando(r);
    setMotivo('');
    setErroCancel('');
  };

  const confirmarCancelamento = async () => {
    if (!cancelando) return;
    const m = motivo.trim();
    if (m.length < 3) { setErroCancel('Informe o motivo do cancelamento (mínimo 3 caracteres).'); return; }
    setEnviando(true);
    setErroCancel('');
    try {
      const res = await fetch(`/api/financeiro/recibos/${cancelando.id}/cancelar`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ motivo: m }),
      });
      if (!res.ok) {
        setErroCancel(await lerErro(res, 'Erro ao cancelar o recibo.'));
        return;
      }
      toast('Recibo cancelado.', 'ok');
      setCancelando(null);
      await carregar();
    } catch {
      setErroCancel('Erro ao cancelar o recibo.');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div>
      <p className={styles.hint}>
        Recibos numerados de dízimo, oferta e doação. O número é sequencial por ano e nunca é reutilizado: recibos cancelados permanecem na lista.
        Para emitir, use o botão &quot;Emitir recibo&quot; na aba Lançamentos.
      </p>

      <div className={styles.toolbar}>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="rec-ano">Ano</label>
          <select id="rec-ano" className={styles.input} value={ano} onChange={(e) => setAno(e.target.value)}>
            {Array.from({ length: 6 }, (_, i) => String(anoAtual - i)).map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="rec-status">Situação</label>
          <select id="rec-status" className={styles.input} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Todas</option>
            <option value="EMITIDO">Emitido</option>
            <option value="CANCELADO">Cancelado</option>
          </select>
        </div>
      </div>

      {erro && <p className={styles.error} role="alert">{erro}</p>}

      {loading ? (
        <div>Carregando recibos...</div>
      ) : itens.length === 0 ? (
        <EmptyState
          icon={<Receipt size={30} />}
          title="Nenhum recibo encontrado"
          message="Emita recibos pela aba Lançamentos, nas entradas de dízimo, oferta ou doação."
        />
      ) : (
        <TableWrap>
          <thead>
            <tr>
              <th>Número</th>
              <th>Data</th>
              <th>Contribuinte</th>
              <th className={styles.right}>Valor</th>
              <th>Situação</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {itens.map((r) => (
              <tr key={r.id}>
                <td><strong>{r.numeroFormatado}</strong></td>
                <td>{r.createdAt ? new Date(r.createdAt).toLocaleDateString('pt-BR', { timeZone: 'America/Fortaleza' }) : '—'}</td>
                <td>{r.contribuinteNome}</td>
                <td className={styles.right}>{formatarMoeda(r.valor)}</td>
                <td>
                  {r.status === 'CANCELADO' ? <Badge variant="err">Cancelado</Badge> : <Badge variant="ok">Emitido</Badge>}
                  {r.motivoCancelamento && <div className={styles.muted}>{r.motivoCancelamento}</div>}
                </td>
                <td className={styles.right} style={{ whiteSpace: 'nowrap' }}>
                  <Button size="sm" variant="secondary" icon={<Printer size={14} />} onClick={() => abrirImpressaoRecibo(r.id)}>Imprimir</Button>{' '}
                  {r.status === 'EMITIDO' && (
                    <Button size="sm" variant="danger" icon={<Ban size={14} />} onClick={() => abrirCancelamento(r)}>Cancelar</Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}

      <Modal
        open={!!cancelando}
        title="Cancelar recibo"
        description={cancelando ? `Recibo ${cancelando.numeroFormatado} de ${cancelando.contribuinteNome}. O número não será reutilizado.` : ''}
        onClose={() => setCancelando(null)}
        onSave={confirmarCancelamento}
        saveLabel={enviando ? 'Cancelando...' : 'Confirmar cancelamento'}
        saveDisabled={enviando}
        danger
        size="sm"
      >
        <div className={styles.field}>
          <label className={styles.label} htmlFor="rec-motivo">Motivo do cancelamento</label>
          <textarea id="rec-motivo" className={styles.textarea} value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={500} />
        </div>
        {erroCancel && <p className={styles.formError} role="alert">{erroCancel}</p>}
      </Modal>
    </div>
  );
}
