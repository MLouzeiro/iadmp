'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Printer, ArrowLeft } from 'lucide-react';
import Button from '@/components/ui/Button';
import { formatarMoeda } from '@/lib/formatar';
import { formatarDataBR } from '@/lib/datas';
import styles from '@/components/admin/financeiro/recibos.module.css';

interface ReciboDetalhe {
  id: string;
  numeroFormatado: string;
  contribuinteNome: string;
  contribuinteDocumento: string | null;
  valor: number;
  valorExtenso: string;
  descricao: string | null;
  status: 'EMITIDO' | 'CANCELADO';
  motivoCancelamento: string | null;
  aviso: string | null;
  dataLancamento: string;
  categoria: string | null;
  igreja: {
    nome: string;
    organizacao?: string | null;
    cnpj: string | null;
    logoUrl: string | null;
    endereco: string | null;
    telefone: string | null;
    email: string | null;
  };
}

const CATEGORIA_LABEL: Record<string, string> = { DIZIMO: 'dízimo', OFERTA: 'oferta', DOACAO: 'doação' };

export default function ReciboImprimirPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const id = params?.id;
  const [recibo, setRecibo] = useState<ReciboDetalhe | null>(null);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState('');

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    setErro('');
    fetch(`/api/financeiro/recibos/${encodeURIComponent(id)}`)
      .then(async (r) => {
        if (!r.ok) {
          const d = await r.json().catch(() => ({}));
          throw new Error((d && d.error) || 'Erro ao carregar o recibo.');
        }
        return r.json();
      })
      .then((d) => setRecibo(d))
      .catch((e: Error) => { setRecibo(null); setErro(e.message); })
      .finally(() => setLoading(false));
  }, [id]);

  const referente = recibo
    ? recibo.descricao || (recibo.categoria ? CATEGORIA_LABEL[recibo.categoria] ?? recibo.categoria.toLowerCase() : 'contribuição')
    : '';

  return (
    <div className={styles.pagina}>
      <div className={`${styles.barra} ${styles.semImpressao}`}>
        <Button variant="secondary" size="sm" icon={<ArrowLeft size={14} />} onClick={() => router.push('/admin/financeiro')}>
          Voltar
        </Button>
        <span className={styles.spacer} />
        <Button icon={<Printer size={15} />} onClick={() => window.print()} disabled={!recibo}>Imprimir</Button>
      </div>

      {loading && <div>Carregando recibo...</div>}
      {erro && <p className={styles.error} role="alert">{erro}</p>}

      {recibo && (
        <div className={styles.recibo}>
          {recibo.status === 'CANCELADO' && <div className={styles.marcaDagua}>CANCELADO</div>}

          <div className={styles.cabecalho}>
            {recibo.igreja.logoUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={recibo.igreja.logoUrl} alt="Logo da igreja" className={styles.logo} />
            )}
            <div className={styles.igreja}>
              <h1>{recibo.igreja.nome}</h1>
              {recibo.igreja.cnpj && <p>CNPJ {recibo.igreja.cnpj}</p>}
              {recibo.igreja.endereco && <p>{recibo.igreja.endereco}</p>}
              {(recibo.igreja.telefone || recibo.igreja.email) && (
                <p>{[recibo.igreja.telefone, recibo.igreja.email].filter(Boolean).join(' · ')}</p>
              )}
            </div>
          </div>

          <h2 className={styles.titulo}>RECIBO Nº {recibo.numeroFormatado}</h2>
          <div className={styles.valorDestaque}>{formatarMoeda(recibo.valor)}</div>

          <p className={styles.texto}>
            Recebemos de <strong>{recibo.contribuinteNome}</strong>
            {recibo.contribuinteDocumento ? ` (${recibo.contribuinteDocumento})` : ''} a importância de{' '}
            <strong>{formatarMoeda(recibo.valor)}</strong> ({recibo.valorExtenso}) referente a {referente}.
          </p>

          <p className={styles.data}>{formatarDataBR(recibo.dataLancamento)}</p>

          <div className={styles.assinatura}>Tesoureiro(a)</div>

          {recibo.status === 'CANCELADO' && (
            <div className={styles.motivo}>Recibo cancelado. Motivo: {recibo.motivoCancelamento || 'não informado'}</div>
          )}

          {recibo.aviso && <p className={styles.aviso}>{recibo.aviso}</p>}
        </div>
      )}
    </div>
  );
}
