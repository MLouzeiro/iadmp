'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Printer, ArrowLeft } from 'lucide-react';
import Button from '@/components/ui/Button';
import { formatarMoeda } from '@/lib/formatar';
import { lerErroPrebenda, rotuloMes } from '@/components/admin/financeiro/prebenda-comum';
import styles from '@/components/admin/financeiro/prebenda.module.css';

interface Informe {
  ano: number;
  fontePagadora: { nome: string; cnpj: string | null };
  beneficiario: { nome: string; cpf: string; tipo: string };
  meses: { mes: string; rendimentos: number; inss: number; irrf: number; pagamentos: number }[];
  totais: { rendimentos: number; inss: number; irrf: number };
  aviso: string;
  alertas?: string[];
  observacoes?: string[];
  emitidoEm?: string;
}

function InformeConteudo() {
  const router = useRouter();
  const params = useSearchParams();
  const beneficiarioId = params.get('beneficiarioId') ?? '';
  const anoUrl = Number(params.get('ano'));
  const [ano, setAno] = useState(Number.isInteger(anoUrl) && anoUrl > 2000 ? anoUrl : new Date().getFullYear() - 1);
  const [informe, setInforme] = useState<Informe | null>(null);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState('');

  useEffect(() => {
    if (!beneficiarioId) { setLoading(false); setErro('Beneficiário não informado.'); return; }
    setLoading(true);
    setErro('');
    fetch(`/api/financeiro/prebenda/informe?ano=${ano}&beneficiarioId=${encodeURIComponent(beneficiarioId)}`)
      .then(async (r) => {
        if (!r.ok) throw new Error(await lerErroPrebenda(r, 'Erro ao gerar o informe de rendimentos.'));
        return r.json();
      })
      .then((d) => setInforme(d))
      .catch((e: Error) => { setInforme(null); setErro(e.message); })
      .finally(() => setLoading(false));
  }, [ano, beneficiarioId]);

  return (
    <div className={styles.pagina}>
      <div className={`${styles.barra} ${styles.semImpressao}`}>
        <Button variant="secondary" size="sm" icon={<ArrowLeft size={14} />} onClick={() => router.push('/admin/financeiro')}>
          Voltar
        </Button>
        <div className={styles.field} style={{ minWidth: 120 }}>
          <label className={styles.label} htmlFor="informe-ano">Ano-calendário</label>
          <select id="informe-ano" className={styles.input} value={ano} onChange={(e) => setAno(Number(e.target.value))}>
            {Array.from({ length: 7 }, (_, i) => new Date().getFullYear() - i).map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
        </div>
        <span className={styles.spacer} />
        <Button icon={<Printer size={15} />} onClick={() => window.print()} disabled={!informe}>Imprimir</Button>
      </div>

      {loading && <div>Carregando informe...</div>}
      {erro && <p className={styles.error} role="alert">{erro}</p>}

      {informe && (
        <>
          {informe.alertas && informe.alertas.length > 0 && (
            <div className={styles.alertaPerigo} role="alert">
              {informe.alertas.map((a, i) => <div key={i}>{a}</div>)}
            </div>
          )}

          <h2 className={styles.informeTitulo}>Comprovante de Rendimentos Pagos e de Imposto sobre a Renda Retido na Fonte</h2>
          <p className={styles.informeSub}>
            Ano-calendário {informe.ano}
            {informe.emitidoEm && ` · Emitido em ${new Date(informe.emitidoEm).toLocaleString('pt-BR', { timeZone: 'America/Fortaleza' })}`}
          </p>

          <div className={styles.quadro}>
            <h3 className={styles.quadroTitulo}>1. Fonte pagadora</h3>
            <div className={styles.quadroCorpo}>
              <div className={styles.quadroLinha}><span>Nome</span><strong>{informe.fontePagadora.nome}</strong></div>
              <div className={styles.quadroLinha}>
                <span>CNPJ</span>
                <strong>{informe.fontePagadora.cnpj ?? 'CNPJ não cadastrado — informe em Configurações do financeiro'}</strong>
              </div>
            </div>
          </div>

          <div className={styles.quadro}>
            <h3 className={styles.quadroTitulo}>2. Beneficiário</h3>
            <div className={styles.quadroCorpo}>
              <div className={styles.quadroLinha}><span>Nome</span><strong>{informe.beneficiario.nome}</strong></div>
              <div className={styles.quadroLinha}><span>CPF</span><strong className={styles.mono}>{informe.beneficiario.cpf}</strong></div>
            </div>
          </div>

          <div className={styles.quadro}>
            <h3 className={styles.quadroTitulo}>3. Rendimentos tributáveis</h3>
            <div className={styles.quadroCorpo}>
              <div className={styles.quadroLinha}><span>Total dos rendimentos</span><strong>{formatarMoeda(informe.totais.rendimentos)}</strong></div>
              <div className={styles.quadroLinha}><span>Contribuição previdenciária oficial</span><strong>{formatarMoeda(informe.totais.inss)}</strong></div>
              <div className={styles.quadroLinha}><span>Imposto sobre a renda retido na fonte</span><strong>{formatarMoeda(informe.totais.irrf)}</strong></div>
            </div>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem', color: 'var(--text-primary)' }}>
              <thead>
                <tr>
                  <th style={{ textAlign: 'left', padding: '0.4rem 0.8rem' }}>Mês</th>
                  <th className={styles.right} style={{ padding: '0.4rem 0.8rem' }}>Rendimentos</th>
                  <th className={styles.right} style={{ padding: '0.4rem 0.8rem' }}>Contribuição previdenciária</th>
                  <th className={styles.right} style={{ padding: '0.4rem 0.8rem' }}>IRRF</th>
                </tr>
              </thead>
              <tbody>
                {informe.meses.map((m) => (
                  <tr key={m.mes}>
                    <td style={{ padding: '0.3rem 0.8rem' }}>{rotuloMes(m.mes)}</td>
                    <td className={styles.right} style={{ padding: '0.3rem 0.8rem' }}>{formatarMoeda(m.rendimentos)}</td>
                    <td className={styles.right} style={{ padding: '0.3rem 0.8rem' }}>{formatarMoeda(m.inss)}</td>
                    <td className={styles.right} style={{ padding: '0.3rem 0.8rem' }}>{formatarMoeda(m.irrf)}</td>
                  </tr>
                ))}
                <tr className={styles.totais}>
                  <td style={{ padding: '0.4rem 0.8rem' }}>Total</td>
                  <td className={styles.right} style={{ padding: '0.4rem 0.8rem' }}>{formatarMoeda(informe.totais.rendimentos)}</td>
                  <td className={styles.right} style={{ padding: '0.4rem 0.8rem' }}>{formatarMoeda(informe.totais.inss)}</td>
                  <td className={styles.right} style={{ padding: '0.4rem 0.8rem' }}>{formatarMoeda(informe.totais.irrf)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <p className={styles.alerta} role="note"><strong>Atenção:</strong> {informe.aviso}</p>
          {informe.observacoes && informe.observacoes.length > 0 && (
            <ul className={styles.hint} aria-label="Observações">
              {informe.observacoes.map((o, i) => <li key={i}>{o}</li>)}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

export default function InformeRendimentosPage() {
  return (
    <Suspense fallback={<div>Carregando informe...</div>}>
      <InformeConteudo />
    </Suspense>
  );
}
