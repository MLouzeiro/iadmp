'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Printer, ArrowLeft } from 'lucide-react';
import Button from '@/components/ui/Button';
import RelatorioView, {
  periodoTexto,
  tituloRelatorio,
  type RelatorioContabil,
} from '@/components/admin/financeiro/RelatorioView';
import { formatarDataHora } from '@/lib/datas';
import styles from '@/components/admin/financeiro/relatorios.module.css';

function Conteudo() {
  const router = useRouter();
  const sp = useSearchParams();
  const qs = sp?.toString() ?? '';
  const [rel, setRel] = useState<RelatorioContabil | null>(null);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState('');

  useEffect(() => {
    setLoading(true);
    setErro('');
    fetch(`/api/financeiro/relatorios/contabeis?${qs}`)
      .then(async (r) => {
        if (!r.ok) {
          const d = await r.json().catch(() => ({}));
          throw new Error((d && d.error) || 'Erro ao carregar o relatório.');
        }
        return r.json();
      })
      .then((d) => setRel(d))
      .catch((e: Error) => { setRel(null); setErro(e.message); })
      .finally(() => setLoading(false));
  }, [qs]);

  return (
    <div className={styles.pagina}>
      <div className={`${styles.barra} ${styles.semImpressao}`}>
        <Button variant="secondary" size="sm" icon={<ArrowLeft size={14} />} onClick={() => router.push('/admin/financeiro')}>
          Voltar
        </Button>
        <span className={styles.spacer} />
        <Button icon={<Printer size={15} />} onClick={() => window.print()} disabled={!rel}>Imprimir</Button>
      </div>

      {loading && <div>Carregando relatório...</div>}
      {erro && <p className={styles.error} role="alert">{erro}</p>}

      {rel && (
        <div className={styles.folha}>
          <div className={styles.cabecalho}>
            <h1>{rel.organizacao.nome}</h1>
            <h2>{tituloRelatorio(rel.tipo)}</h2>
            <p>Período: {periodoTexto(rel)}</p>
          </div>

          <RelatorioView relatorio={rel} />

          <p className={styles.geradoEm}>Gerado em {formatarDataHora(rel.geradoEm)}</p>

          <div className={styles.assinaturas}>
            <div className={styles.assinatura}>Tesoureiro(a)</div>
            <div className={styles.assinatura}>Pastor(a) presidente</div>
            <div className={styles.assinatura}>Conselho fiscal</div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function RelatorioImprimirPage() {
  return (
    <Suspense fallback={<div>Carregando relatório...</div>}>
      <Conteudo />
    </Suspense>
  );
}
