'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Calculator } from 'lucide-react';
import Button from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { formatarMoeda } from './financeiro-comum';
import { lerErroPrebenda, type Beneficiario, type Simulacao } from './prebenda-comum';
import styles from './prebenda.module.css';

interface Props {
  beneficiarios: Beneficiario[];
  onRegistrado: () => void;
}

function pct(v: string): string {
  const n = parseFloat(v);
  if (!Number.isFinite(n)) return v;
  return `${n.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
}

export default function PrebendaNovoPagamento({ beneficiarios, onRegistrado }: Props) {
  const { toast } = useToast();
  const ativos = useMemo(() => beneficiarios.filter((b) => b.ativo), [beneficiarios]);
  const [benefId, setBenefId] = useState('');
  const [competencia, setCompetencia] = useState('');
  const [data, setData] = useState('');
  const [valor, setValor] = useState('');
  const [dependentes, setDependentes] = useState('0');
  const [observacoes, setObservacoes] = useState('');
  const [sim, setSim] = useState<Simulacao | null>(null);
  const [simErro, setSimErro] = useState('');
  const [simulando, setSimulando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  const seq = useRef(0);

  const beneficiario = ativos.find((b) => b.id === benefId) ?? null;

  const escolher = (id: string) => {
    setBenefId(id);
    const b = ativos.find((x) => x.id === id);
    if (b) {
      setDependentes(String(b.dependentes));
      setValor(b.valorPadrao !== null && b.valorPadrao !== undefined ? String(b.valorPadrao) : '');
    }
    setSim(null);
  };

  const valorNum = Number(valor);
  const depNum = Number(dependentes);
  const entradaValida =
    !!beneficiario && Number.isFinite(valorNum) && valorNum > 0 && Number.isInteger(depNum) && depNum >= 0 && /^\d{4}-\d{2}-\d{2}$/.test(data);

  useEffect(() => {
    if (!entradaValida || !beneficiario) { setSim(null); setSimErro(''); return; }
    const minha = ++seq.current;
    const t = setTimeout(() => {
      setSimulando(true);
      fetch('/api/financeiro/prebenda/simular', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          valorBruto: valorNum,
          dependentes: depNum,
          reterInss: beneficiario.reterInss,
          dataPagamento: data,
        }),
      })
        .then(async (r) => {
          if (!r.ok) throw new Error(await lerErroPrebenda(r, 'Erro ao simular o cálculo.'));
          return r.json();
        })
        .then((d: Simulacao) => { if (minha === seq.current) { setSim(d); setSimErro(''); } })
        .catch((e: Error) => { if (minha === seq.current) { setSim(null); setSimErro(e.message); } })
        .finally(() => { if (minha === seq.current) setSimulando(false); });
    }, 400);
    return () => clearTimeout(t);
  }, [entradaValida, beneficiario, valorNum, depNum, data]);

  const registrar = async () => {
    setErro('');
    if (!beneficiario) { setErro('Selecione o beneficiário.'); return; }
    if (!/^\d{4}-\d{2}$/.test(competencia)) { setErro('Informe a competência.'); return; }
    if (!entradaValida) { setErro('Informe a data do pagamento e um valor bruto maior que zero.'); return; }
    setEnviando(true);
    try {
      const res = await fetch('/api/financeiro/prebenda/pagamentos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          beneficiarioId: beneficiario.id,
          competencia,
          dataPagamento: data,
          valorBruto: valorNum,
          dependentes: depNum,
          ...(observacoes.trim() ? { observacoes: observacoes.trim() } : {}),
        }),
      });
      if (res.ok) {
        toast('Pagamento registrado.', 'ok');
        setValor(beneficiario.valorPadrao !== null && beneficiario.valorPadrao !== undefined ? String(beneficiario.valorPadrao) : '');
        setObservacoes('');
        setSim(null);
        onRegistrado();
      } else {
        setErro(await lerErroPrebenda(res, 'Erro ao registrar o pagamento.'));
      }
    } finally {
      setEnviando(false);
    }
  };

  const c = sim?.calculo;

  return (
    <section className={styles.secao} aria-labelledby="prebenda-novo">
      <div className={styles.secaoHead}>
        <h3 id="prebenda-novo" className={styles.titulo}>Novo pagamento</h3>
      </div>
      <p className={styles.hint}>
        Sai do caixa o valor líquido; o IRRF/INSS retido fica a recolher até o pagamento do DARF.
      </p>

      {ativos.length === 0 ? (
        <p className={styles.hint}>Cadastre um beneficiário ativo para registrar pagamentos.</p>
      ) : (
        <>
          <div className={styles.gridForm}>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="pg-benef">Beneficiário</label>
              <select id="pg-benef" className={styles.input} value={benefId} onChange={(e) => escolher(e.target.value)}>
                <option value="">Selecione...</option>
                {ativos.map((b) => <option key={b.id} value={b.id}>{b.nome}</option>)}
              </select>
            </div>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="pg-comp">Competência</label>
              <input id="pg-comp" type="month" className={styles.input} value={competencia} onChange={(e) => setCompetencia(e.target.value)} />
            </div>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="pg-data">Data do pagamento</label>
              <input id="pg-data" type="date" className={styles.input} value={data} onChange={(e) => setData(e.target.value)} />
            </div>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="pg-valor">Valor bruto (R$)</label>
              <input id="pg-valor" type="number" min={0} step="0.01" className={styles.input} value={valor} onChange={(e) => setValor(e.target.value)} />
            </div>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="pg-dep">Dependentes</label>
              <input id="pg-dep" type="number" min={0} step={1} className={styles.input} value={dependentes} onChange={(e) => setDependentes(e.target.value)} />
            </div>
          </div>
          <div className={styles.field} style={{ marginBottom: '0.9rem' }}>
            <label className={styles.label} htmlFor="pg-obs">Observações (opcional)</label>
            <textarea id="pg-obs" className={styles.textarea} value={observacoes} onChange={(e) => setObservacoes(e.target.value)} />
          </div>

          {simulando && <p className={styles.muted}>Calculando...</p>}
          {simErro && <p className={styles.error} role="alert">{simErro}</p>}

          {sim && c && (
            <div aria-label="Cálculo da retenção">
              <ul className={styles.calculo}>
                <li className={styles.calculoItem}><span>Bruto</span><span>{formatarMoeda(c.bruto)}</span></li>
                <li className={styles.calculoItem}><span>INSS</span><span>{formatarMoeda(c.inss)}</span></li>
                <li className={styles.calculoItem}>
                  <span>Deduções ({c.descontoSimplificado ? 'desconto simplificado' : 'deduções legais'})</span>
                  <span>{formatarMoeda(c.deducaoAplicada)}</span>
                </li>
                <li className={styles.calculoItem}><span>Base de cálculo</span><span>{formatarMoeda(c.baseCalculo)}</span></li>
                <li className={styles.calculoItem}><span>Alíquota</span><span>{pct(c.aliquota)}</span></li>
                <li className={styles.calculoItem}><span>IRRF pela tabela</span><span>{formatarMoeda(c.irrfTabela)}</span></li>
                <li className={styles.calculoItem}><span>Redutor</span><span>{formatarMoeda(c.redutor)}</span></li>
                <li className={styles.calculoItem}><span>IRRF retido</span><span>{formatarMoeda(c.irrf)}</span></li>
                <li className={styles.calculoTotal}><span>Líquido a pagar</span><span>{formatarMoeda(c.liquido)}</span></li>
              </ul>
              <p className={styles.alerta} role="note"><strong>Atenção:</strong> {sim.aviso}</p>
              {!sim.tabelaConferida && (
                <p className={styles.alertaPerigo} role="alert">
                  Tabela fiscal de {sim.tabelaAno} ainda não conferida pelo contador.
                </p>
              )}
            </div>
          )}

          {erro && <p className={styles.formError} role="alert">{erro}</p>}

          <div className={styles.row} style={{ marginTop: '0.9rem', marginBottom: 0 }}>
            <Button icon={<Calculator size={15} />} onClick={registrar} disabled={enviando}>
              {enviando ? 'Registrando...' : 'Registrar pagamento'}
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
