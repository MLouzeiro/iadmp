'use client';

import { useEffect, useState } from 'react';
import Modal from '@/components/ui/Modal';
import UploadField from '@/components/ui/UploadField';
import { formatarMoeda } from '@/lib/formatar';
import styles from './prebenda.module.css';

interface Props {
  open: boolean;
  descricao: string;
  valor: number;
  /** Organização usada no upload do comprovante. */
  organizacaoId: string;
  onClose: () => void;
  /** Deve lançar Error com a mensagem da API em caso de falha. */
  onConfirmar: (dataPagamento: string, comprovante: string) => Promise<void>;
}

function hoje() {
  return new Date().toISOString().slice(0, 10);
}

export default function PagamentoDespesaModal({ open, descricao, valor, organizacaoId, onClose, onConfirmar }: Props) {
  const [data, setData] = useState(hoje());
  const [comprovante, setComprovante] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');

  useEffect(() => {
    if (open) {
      setData(hoje());
      setComprovante('');
      setErro('');
    }
  }, [open]);

  const confirmar = async () => {
    if (!data) { setErro('Informe a data do pagamento.'); return; }
    if (!comprovante) { setErro('Anexe o comprovante do pagamento.'); return; }
    setEnviando(true);
    setErro('');
    try {
      await onConfirmar(data, comprovante);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao registrar o pagamento.');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Modal
      open={open}
      title="Registrar pagamento"
      description={`${descricao} · ${formatarMoeda(valor)}. O pagamento gera uma saída no caixa.`}
      onClose={onClose}
      onSave={confirmar}
      saveLabel={enviando ? 'Registrando...' : 'Confirmar pagamento'}
      saveDisabled={enviando}
      size="sm"
    >
      <div className={styles.field}>
        <label className={styles.label} htmlFor="pagamento-data">Data do pagamento</label>
        <input
          id="pagamento-data"
          type="date"
          className={styles.input}
          value={data}
          onChange={(e) => setData(e.target.value)}
        />
      </div>
      <div className={styles.field}>
        <UploadField
          organizacaoId={organizacaoId}
          value={comprovante}
          onChange={setComprovante}
          pasta="comprovantes"
          accept="image/jpeg,image/png,image/webp,application/pdf"
          label="Comprovante (obrigatório): imagem ou PDF"
        />
      </div>
      {erro && <p className={styles.formError} role="alert">{erro}</p>}
    </Modal>
  );
}
