'use client';

import { useEffect, useRef, useState } from 'react';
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
  const [membroId, setMembroId] = useState<string | null>(null);
  const [sugestoes, setSugestoes] = useState<{ id: string; nome: string }[]>([]);
  const nomeEscolhido = useRef('');

  useEffect(() => {
    if (lancamento) {
      setNome(lancamento.nomeSugerido ?? '');
      setDoc('');
      setErro('');
      setMembroId(null);
      setSugestoes([]);
      nomeEscolhido.current = '';
    }
  }, [lancamento]);

  // Sugere membros da igreja do lançamento enquanto o nome é digitado.
  useEffect(() => {
    const busca = nome.trim();
    if (!lancamento || busca.length < 2 || busca === nomeEscolhido.current) { setSugestoes([]); return; }
    let cancelado = false;
    const t = setTimeout(async () => {
      try {
        const q = new URLSearchParams({ eventoFinanceiroId: lancamento.id, busca });
        const res = await fetch(`/api/financeiro/recibos/membros?${q}`);
        if (!res.ok || cancelado) return;
        const lista = await res.json();
        if (!cancelado) setSugestoes(Array.isArray(lista) ? lista : []);
      } catch {
        if (!cancelado) setSugestoes([]);
      }
    }, 300);
    return () => { cancelado = true; clearTimeout(t); };
  }, [nome, lancamento]);

  const alterarNome = (valor: string) => {
    setNome(valor);
    if (membroId && valor !== nomeEscolhido.current) setMembroId(null);
  };

  const escolherMembro = (m: { id: string; nome: string }) => {
    nomeEscolhido.current = m.nome;
    setNome(m.nome);
    setMembroId(m.id);
    setSugestoes([]);
  };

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
      if (membroId) body.membroId = membroId;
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
        <input
          id="recibo-nome"
          className={styles.input}
          value={nome}
          maxLength={160}
          autoComplete="off"
          placeholder="Digite para buscar o membro ou informe o nome"
          onChange={(e) => alterarNome(e.target.value)}
        />
        {sugestoes.length > 0 && (
          <ul className={styles.sugestoes} aria-label="Membros encontrados">
            {sugestoes.map((m) => (
              <li key={m.id}>
                <button type="button" className={styles.sugestao} onClick={() => escolherMembro(m)}>{m.nome}</button>
              </li>
            ))}
          </ul>
        )}
        {membroId && <p className={styles.vinculado}>Membro vinculado ao recibo.</p>}
      </div>
      <div className={styles.field} style={{ marginTop: '0.75rem' }}>
        <label className={styles.label} htmlFor="recibo-doc">CPF/CNPJ (opcional)</label>
        <input id="recibo-doc" className={styles.input} value={doc} onChange={(e) => setDoc(e.target.value)} />
      </div>
      {erro && <p className={styles.formError} role="alert">{erro}</p>}
    </Modal>
  );
}
