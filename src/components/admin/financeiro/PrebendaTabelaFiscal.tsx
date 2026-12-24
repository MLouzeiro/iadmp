'use client';

import { useCallback, useEffect, useState } from 'react';
import { Pencil, Download, Plus, Trash2 } from 'lucide-react';
import Button from '@/components/ui/Button';
import Badge from '@/components/ui/Badge';
import Modal from '@/components/ui/Modal';
import EmptyState from '@/components/ui/EmptyState';
import { useToast } from '@/components/ui/Toast';
import { formatarMoeda } from './financeiro-comum';
import { lerErroPrebenda, dataBR, type TabelaFiscal } from './prebenda-comum';
import styles from './prebenda.module.css';

interface Props {
  isMaster: boolean;
  versao: number;
}

interface FaixaForm { ate: string; aliquota: string; deducao: string }

interface TabelaForm {
  faixas: FaixaForm[];
  deducaoDependente: string;
  descontoSimplificado: string;
  temRedutor: boolean;
  redutor: { ate: string; reducaoMaxima: string; ateParcial: string; constante: string; fator: string };
  minimoRetencao: string;
  inssAliquota: string;
  inssTeto: string;
  prazos: Record<'darfDia' | 'reinfDia' | 'dctfwebDia' | 'informeMes' | 'informeDia' | 'ecfMes' | 'ecfDia', string>;
  conferida: boolean;
  observacoes: string;
}

const PRAZOS_ROTULOS: [keyof TabelaForm['prazos'], string][] = [
  ['darfDia', 'Dia do DARF'],
  ['reinfDia', 'Dia da EFD-Reinf'],
  ['dctfwebDia', 'Dia da DCTFWeb'],
  ['informeMes', 'Mês do informe'],
  ['informeDia', 'Dia do informe'],
  ['ecfMes', 'Mês da ECF'],
  ['ecfDia', 'Dia da ECF'],
];

function paraForm(t: TabelaFiscal): TabelaForm {
  return {
    faixas: t.faixasIrrf.map((f) => ({ ate: f.ate === null ? '' : String(f.ate), aliquota: String(f.aliquota), deducao: String(f.deducao) })),
    deducaoDependente: String(t.deducaoDependente),
    descontoSimplificado: String(t.descontoSimplificado),
    temRedutor: !!t.redutor,
    redutor: {
      ate: String(t.redutor?.ate ?? ''),
      reducaoMaxima: String(t.redutor?.reducaoMaxima ?? ''),
      ateParcial: String(t.redutor?.ateParcial ?? ''),
      constante: String(t.redutor?.constante ?? ''),
      fator: String(t.redutor?.fator ?? ''),
    },
    minimoRetencao: String(t.minimoRetencao),
    inssAliquota: String(t.inssAliquota),
    inssTeto: String(t.inssTeto),
    prazos: Object.fromEntries(Object.entries(t.prazos).map(([k, v]) => [k, String(v)])) as TabelaForm['prazos'],
    conferida: t.conferida,
    observacoes: t.observacoes ?? '',
  };
}

export default function PrebendaTabelaFiscal({ isMaster, versao }: Props) {
  const { toast } = useToast();
  const anoAtual = new Date().getFullYear();
  const [tabela, setTabela] = useState<TabelaFiscal | null>(null);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState('');
  const [aberto, setAberto] = useState(false);
  const [form, setForm] = useState<TabelaForm | null>(null);
  const [formErro, setFormErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  const carregar = useCallback(() => {
    setLoading(true);
    setErro('');
    fetch('/api/financeiro/prebenda/tabelas')
      .then(async (r) => {
        if (!r.ok) throw new Error(await lerErroPrebenda(r, 'Erro ao carregar a tabela fiscal.'));
        return r.json();
      })
      .then((d) => {
        const lista: TabelaFiscal[] = Array.isArray(d) ? d : [];
        setTabela(lista.find((t) => t.ano === anoAtual) ?? null);
      })
      .catch((e: Error) => { setTabela(null); setErro(e.message); })
      .finally(() => setLoading(false));
  }, [anoAtual]);

  useEffect(() => { carregar(); }, [carregar, versao]);

  const carregarSugestao = async () => {
    setEnviando(true);
    try {
      const res = await fetch('/api/financeiro/prebenda/tabelas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ usarSugestao: true }),
      });
      if (res.ok) {
        toast('Tabela sugerida carregada. Ela precisa ser conferida pelo contador.', 'ok');
        carregar();
      } else {
        toast(await lerErroPrebenda(res, 'Erro ao carregar a tabela sugerida.'), 'err');
      }
    } finally {
      setEnviando(false);
    }
  };

  const abrirEdicao = () => {
    if (!tabela) return;
    setForm(paraForm(tabela));
    setFormErro('');
    setAberto(true);
  };

  const setFaixa = (i: number, campo: keyof FaixaForm, v: string) => {
    if (!form) return;
    setForm({ ...form, faixas: form.faixas.map((f, j) => (j === i ? { ...f, [campo]: v } : f)) });
  };

  const num = (v: string) => (v.trim() === '' ? NaN : Number(v));

  const salvar = async () => {
    if (!form || !tabela) return;
    const faixasIrrf = form.faixas.map((f) => ({
      ate: f.ate.trim() === '' ? null : Number(f.ate),
      aliquota: num(f.aliquota),
      deducao: num(f.deducao),
    }));
    if (faixasIrrf.length === 0 || faixasIrrf.some((f) => Number.isNaN(f.aliquota) || Number.isNaN(f.deducao) || (f.ate !== null && Number.isNaN(f.ate)))) {
      setFormErro('Preencha todas as faixas do IRRF com números válidos.');
      return;
    }
    const prazos = Object.fromEntries(Object.entries(form.prazos).map(([k, v]) => [k, num(v)])) as Record<string, number>;
    const principais = [num(form.deducaoDependente), num(form.descontoSimplificado), num(form.minimoRetencao), num(form.inssAliquota), num(form.inssTeto), ...Object.values(prazos)];
    if (principais.some((n) => Number.isNaN(n))) {
      setFormErro('Preencha todos os campos numéricos da tabela.');
      return;
    }
    let redutor: Record<string, number> | null = null;
    if (form.temRedutor) {
      redutor = {
        ate: num(form.redutor.ate),
        reducaoMaxima: num(form.redutor.reducaoMaxima),
        ateParcial: num(form.redutor.ateParcial),
        constante: num(form.redutor.constante),
        fator: num(form.redutor.fator),
      };
      if (Object.values(redutor).some((n) => Number.isNaN(n))) {
        setFormErro('Preencha todos os campos do redutor ou desmarque a opção.');
        return;
      }
    }
    setEnviando(true);
    setFormErro('');
    try {
      const res = await fetch('/api/financeiro/prebenda/tabelas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ano: tabela.ano,
          faixasIrrf,
          deducaoDependente: num(form.deducaoDependente),
          descontoSimplificado: num(form.descontoSimplificado),
          redutor,
          minimoRetencao: num(form.minimoRetencao),
          inssAliquota: num(form.inssAliquota),
          inssTeto: num(form.inssTeto),
          prazos,
          conferida: form.conferida,
          observacoes: form.observacoes.trim() || null,
        }),
      });
      if (res.ok) {
        toast('Tabela fiscal salva.', 'ok');
        setAberto(false);
        carregar();
      } else {
        setFormErro(await lerErroPrebenda(res, 'Erro ao salvar a tabela fiscal.'));
      }
    } finally {
      setEnviando(false);
    }
  };

  const campo = (id: string, rotulo: string, valor: string, onChange: (v: string) => void, step = '0.01') => (
    <div className={styles.field}>
      <label className={styles.label} htmlFor={id}>{rotulo}</label>
      <input id={id} type="number" step={step} className={styles.input} value={valor} onChange={(e) => onChange(e.target.value)} />
    </div>
  );

  return (
    <section className={styles.secao} aria-labelledby="prebenda-tabela">
      <div className={styles.secaoHead}>
        <h3 id="prebenda-tabela" className={styles.titulo}>Tabela fiscal de {anoAtual}</h3>
        <div className={styles.actions}>
          {tabela && (tabela.conferida
            ? <Badge variant="ok">Conferida em {dataBR(tabela.conferidaEm)}</Badge>
            : <Badge variant="warn">Não conferida</Badge>)}
          {isMaster && tabela && (
            <Button size="sm" variant="secondary" icon={<Pencil size={14} />} onClick={abrirEdicao}>Editar tabela</Button>
          )}
        </div>
      </div>

      {erro && <p className={styles.error} role="alert">{erro}</p>}

      {loading ? (
        <div>Carregando tabela fiscal...</div>
      ) : !tabela && !erro ? (
        <EmptyState
          title="Nenhuma tabela fiscal encontrada"
          message={`A tabela de ${anoAtual} ainda não foi cadastrada.${isMaster ? '' : ' Peça ao administrador master para cadastrá-la.'}`}
          action={isMaster ? (
            <Button size="sm" icon={<Download size={15} />} onClick={carregarSugestao} disabled={enviando}>
              Carregar sugestão
            </Button>
          ) : undefined}
        />
      ) : tabela ? (
        <>
          {!tabela.conferida && (
            <p className={styles.alerta} role="alert">
              Esta tabela ainda não foi conferida pelo contador. Os cálculos de retenção podem estar desatualizados.
            </p>
          )}
          <dl className={styles.leitura}>
            <div><dt>Dedução por dependente</dt><dd>{formatarMoeda(tabela.deducaoDependente)}</dd></div>
            <div><dt>Desconto simplificado</dt><dd>{formatarMoeda(tabela.descontoSimplificado)}</dd></div>
            <div><dt>Mínimo para retenção</dt><dd>{formatarMoeda(tabela.minimoRetencao)}</dd></div>
            <div><dt>INSS (alíquota / teto)</dt><dd>{tabela.inssAliquota}% / {formatarMoeda(tabela.inssTeto)}</dd></div>
            <div><dt>Prazos</dt><dd>DARF dia {tabela.prazos.darfDia} · Reinf dia {tabela.prazos.reinfDia} · DCTFWeb dia {tabela.prazos.dctfwebDia}</dd></div>
            <div><dt>Redutor</dt><dd>{tabela.redutor ? `até ${formatarMoeda(tabela.redutor.ate)}` : 'Sem redutor'}</dd></div>
          </dl>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem', color: 'var(--text-primary)' }}>
            <thead>
              <tr>
                <th style={{ textAlign: 'left' }}>Faixa até</th>
                <th className={styles.right}>Alíquota</th>
                <th className={styles.right}>Dedução</th>
              </tr>
            </thead>
            <tbody>
              {tabela.faixasIrrf.map((f, i) => (
                <tr key={i}>
                  <td>{f.ate === null ? 'Acima' : formatarMoeda(f.ate)}</td>
                  <td className={styles.right}>{f.aliquota}%</td>
                  <td className={styles.right}>{formatarMoeda(f.deducao)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {tabela.observacoes && <p className={styles.hint} style={{ marginTop: '0.75rem' }}>{tabela.observacoes}</p>}
        </>
      ) : null}

      <Modal
        open={aberto && !!form}
        title={`Editar tabela fiscal de ${tabela?.ano ?? anoAtual}`}
        description="Os valores devem ser conferidos pelo contador antes de marcar como conferida."
        onClose={() => setAberto(false)}
        onSave={salvar}
        saveLabel={enviando ? 'Salvando...' : 'Salvar tabela'}
        saveDisabled={enviando}
        size="lg"
      >
        {form && (
          <>
            <h4 className={styles.titulo}>Faixas do IRRF (deixe &quot;até&quot; vazio na última)</h4>
            {form.faixas.map((f, i) => (
              <div key={i} className={styles.faixas}>
                {campo(`faixa-ate-${i}`, `Faixa ${i + 1} - até`, f.ate, (v) => setFaixa(i, 'ate', v))}
                {campo(`faixa-aliq-${i}`, `Faixa ${i + 1} - alíquota (%)`, f.aliquota, (v) => setFaixa(i, 'aliquota', v))}
                {campo(`faixa-ded-${i}`, `Faixa ${i + 1} - dedução`, f.deducao, (v) => setFaixa(i, 'deducao', v))}
                <Button
                  size="sm"
                  variant="danger"
                  icon={<Trash2 size={14} />}
                  aria-label={`Remover faixa ${i + 1}`}
                  onClick={() => setForm({ ...form, faixas: form.faixas.filter((_, j) => j !== i) })}
                />
              </div>
            ))}
            <Button
              size="sm"
              variant="secondary"
              icon={<Plus size={14} />}
              onClick={() => setForm({ ...form, faixas: [...form.faixas, { ate: '', aliquota: '', deducao: '' }] })}
            >
              Adicionar faixa
            </Button>

            <div className={styles.gridForm} style={{ marginTop: '1rem' }}>
              {campo('tab-dep', 'Dedução por dependente', form.deducaoDependente, (v) => setForm({ ...form, deducaoDependente: v }))}
              {campo('tab-simpl', 'Desconto simplificado', form.descontoSimplificado, (v) => setForm({ ...form, descontoSimplificado: v }))}
              {campo('tab-min', 'Mínimo para retenção', form.minimoRetencao, (v) => setForm({ ...form, minimoRetencao: v }))}
              {campo('tab-inss', 'INSS - alíquota (%)', form.inssAliquota, (v) => setForm({ ...form, inssAliquota: v }))}
              {campo('tab-teto', 'INSS - teto', form.inssTeto, (v) => setForm({ ...form, inssTeto: v }))}
            </div>

            <label className={styles.checkRow}>
              <input type="checkbox" checked={form.temRedutor} onChange={(e) => setForm({ ...form, temRedutor: e.target.checked })} />
              Esta tabela tem redutor
            </label>
            {form.temRedutor && (
              <div className={styles.gridForm} style={{ marginTop: '0.75rem' }}>
                {campo('red-ate', 'Redutor - até', form.redutor.ate, (v) => setForm({ ...form, redutor: { ...form.redutor, ate: v } }))}
                {campo('red-max', 'Redução máxima', form.redutor.reducaoMaxima, (v) => setForm({ ...form, redutor: { ...form.redutor, reducaoMaxima: v } }))}
                {campo('red-parc', 'Redutor - até (parcial)', form.redutor.ateParcial, (v) => setForm({ ...form, redutor: { ...form.redutor, ateParcial: v } }))}
                {campo('red-const', 'Constante', form.redutor.constante, (v) => setForm({ ...form, redutor: { ...form.redutor, constante: v } }), 'any')}
                {campo('red-fator', 'Fator', form.redutor.fator, (v) => setForm({ ...form, redutor: { ...form.redutor, fator: v } }), 'any')}
              </div>
            )}

            <h4 className={styles.titulo} style={{ marginTop: '1rem' }}>Prazos</h4>
            <div className={styles.gridForm}>
              {PRAZOS_ROTULOS.map(([k, rotulo]) =>
                campo(`prazo-${k}`, rotulo, form.prazos[k], (v) => setForm({ ...form, prazos: { ...form.prazos, [k]: v } }), '1'),
              )}
            </div>

            <div className={styles.field} style={{ marginBottom: '0.75rem' }}>
              <label className={styles.label} htmlFor="tab-obs">Observações</label>
              <textarea id="tab-obs" className={styles.textarea} value={form.observacoes} onChange={(e) => setForm({ ...form, observacoes: e.target.value })} />
            </div>
            <label className={styles.checkRow}>
              <input type="checkbox" checked={form.conferida} onChange={(e) => setForm({ ...form, conferida: e.target.checked })} />
              Conferida pelo contador
            </label>
            {formErro && <p className={styles.formError} role="alert">{formErro}</p>}
          </>
        )}
      </Modal>
    </section>
  );
}
