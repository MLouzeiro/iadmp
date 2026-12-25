'use client';

import { useEffect, useState } from 'react';
import Modal from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { formatarMoeda, lerErro } from './financeiro-comum';
import { abrirImpressaoRecibo } from './RecibosEmitidos';
import styles from './fechamento.module.css';

interface Props {
  lancamento: { id: string; descricao: string; valor: string | number; nomeSugerido?: string } | null;
  onClose: () => void;
}

export default function EmitirReciboModal({ lancamento, onClose }: Props) {
  const { toast } = useToast();
  const [nome, setNome] = useState('');
  const [doc, setDoc] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (lancamento) {
      setNome(lancamento.nomeSugerido ?? '');
      setDoc('');
      setErro('');
    }
  }, [lancamento]);

  const emitir = async () => {
    if (!lancamento) return;
    const n = nome.trim();
    if (n.length < 2) { setErro('Informe o nome do contribuinte.'); return; }
    const digitos = doc.replace(/\D/g, '');
    if (digitos && digitos.length !== 11 && digitos.length !== 14) { setErro('CPF deve ter 11 dígitos e CNPJ 14.'); return; }
    setEnviando(true);
    setErro('');
    try {
      const body: Record<string, string> = { eventoFinanceiroId: lancamento.id, contribuinteNome: n };
      if (digitos) body.contribuinteDocumento = digitos;
      const res = await fetch('/api/financeiro/recibos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) { setErro(await lerErro(res, 'Erro ao emitir o recibo.')); return; }
      const recibo = await res.json();
      toast('Recibo emitido.', 'ok');
      onClose();
      if (recibo?.id) abrirImpressaoRecibo(recibo.id);
    } catch {
      setErro('Erro ao emitir o recibo.');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Modal
      open={!!lancamento}
      title="Emitir recibo"
      description={lancamento ? `${lancamento.descricao} · ${formatarMoeda(Number(lancamento.valor))}` : ''}
      onClose={onClose}
      onSave={emitir}
      saveLabel={enviando ? 'Emitindo...' : 'Emitir recibo'}
      saveDisabled={enviando}
      size="sm"
    >
      <div className={styles.field}>
        <label className={styles.label} htmlFor="recibo-nome">Nome do contribuinte</label>
        <input id="recibo-nome" className={styles.input} value={nome} maxLength={160} onChange={(e) => setNome(e.target.value)} />
      </div>
      <div className={styles.field} style={{ marginTop: '0.75rem' }}>
        <label className={styles.label} htmlFor="recibo-doc">CPF/CNPJ (opcional)</label>
        <input id="recibo-doc" className={styles.input} value={doc} onChange={(e) => setDoc(e.target.value)} />
      </div>
      {erro && <p className={styles.formError} role="alert">{erro}</p>}
    </Modal>
  );
}
