'use client';

import { formatarMoeda } from '@/lib/formatar';
import { formatarDataBR } from '@/lib/datas';
import styles from './relatorios.module.css';

export type TipoRelatorio = 'livro-caixa' | 'demonstracao-resultado' | 'balancete' | 'prestacao-contas';

export const TIPOS_RELATORIO: { id: TipoRelatorio; label: string }[] = [
  { id: 'livro-caixa', label: 'Livro caixa' },
  { id: 'demonstracao-resultado', label: 'Demonstração do resultado' },
  { id: 'balancete', label: 'Balancete' },
  { id: 'prestacao-contas', label: 'Prestação de contas' },
];

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface RelatorioContabil {
  tipo: TipoRelatorio;
  periodo: { inicio: string; fim: string };
  organizacao: { id: string; nome: string };
  geradoEm: string;
  dados: any;
}

const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

export function rotuloMes(anoMes: string) {
  const [a, m] = (anoMes || '').split('-');
  return `${MESES[Number(m) - 1] ?? m}/${a}`;
}

export function tituloRelatorio(tipo: string) {
  return TIPOS_RELATORIO.find((t) => t.id === tipo)?.label ?? tipo;
}

export function periodoTexto(r: RelatorioContabil) {
  return r.tipo === 'prestacao-contas' || r.periodo.inicio === r.periodo.fim
    ? rotuloMes(r.periodo.inicio)
    : `${rotuloMes(r.periodo.inicio)} a ${rotuloMes(r.periodo.fim)}`;
}

const m = (v: unknown) => formatarMoeda(Number(v) || 0);

function BlocoCaixa({ caixa }: { caixa: any }) {
  return (
    <table className={styles.tabela}>
      <tbody>
        <tr><td>Saldo anterior</td><td className={styles.num}>{m(caixa.saldoAnterior)}</td></tr>
        <tr><td>Entradas</td><td className={styles.num}>{m(caixa.entradas)}</td></tr>
        <tr><td>Saídas</td><td className={styles.num}>{m(caixa.saidas)}</td></tr>
        <tr className={styles.total}><td>Saldo final</td><td className={styles.num}>{m(caixa.saldoFinal)}</td></tr>
      </tbody>
    </table>
  );
}

function Resultado({ d }: { d: any }) {
  return (
    <table className={styles.tabela}>
      <tbody>
        <tr><td>Total de receitas</td><td className={styles.num}>{m(d.totalReceitas)}</td></tr>
        <tr><td>Total de despesas</td><td className={styles.num}>{m(d.totalDespesas)}</td></tr>
        <tr className={styles.total}>
          <td>Resultado ({d.situacao === 'SUPERAVIT' ? 'superávit' : 'déficit'})</td>
          <td className={styles.num}>{m(d.resultado)}</td>
        </tr>
      </tbody>
    </table>
  );
}

function ListaContas({ titulo, itens, total }: { titulo: string; itens: any[]; total: unknown }) {
  return (
    <>
      <h3 className={styles.subtitulo}>{titulo}</h3>
      <table className={styles.tabela}>
        <thead><tr><th>Código</th><th>Conta</th><th className={styles.num}>Valor</th></tr></thead>
        <tbody>
          {itens.length === 0 && <tr><td colSpan={3} className={styles.vazio}>Nenhum lançamento no período.</td></tr>}
          {itens.map((i, idx) => (
            <tr key={`${i.codigo}-${idx}`}><td>{i.codigo}</td><td>{i.nome}</td><td className={styles.num}>{m(i.valor)}</td></tr>
          ))}
          <tr className={styles.total}><td colSpan={2}>Total</td><td className={styles.num}>{m(total)}</td></tr>
        </tbody>
      </table>
    </>
  );
}

function Balancete({ d }: { d: any }) {
  const contas: any[] = d.contas || [];
  return (
    <>
      <table className={styles.tabela}>
        <thead>
          <tr><th>Código</th><th>Conta</th><th className={styles.num}>Entradas</th><th className={styles.num}>Saídas</th><th className={styles.num}>Saldo</th></tr>
        </thead>
        <tbody>
          {contas.length === 0 && <tr><td colSpan={5} className={styles.vazio}>Nenhum lançamento no período.</td></tr>}
          {contas.map((c, i) => (
            <tr key={`${c.codigo}-${i}`}>
              <td>{c.codigo}</td><td>{c.nome}</td>
              <td className={styles.num}>{m(c.entradas)}</td>
              <td className={styles.num}>{m(c.saidas)}</td>
              <td className={styles.num}>{m(c.saldo)}</td>
            </tr>
          ))}
          <tr className={styles.total}>
            <td colSpan={2}>Totais</td>
            <td className={styles.num}>{m(d.totais?.entradas)}</td>
            <td className={styles.num}>{m(d.totais?.saidas)}</td>
            <td />
          </tr>
        </tbody>
      </table>
      <h3 className={styles.subtitulo}>Caixa</h3>
      <BlocoCaixa caixa={d.caixa || {}} />
    </>
  );
}

function LivroCaixa({ d }: { d: any }) {
  const linhas: any[] = d.linhas || [];
  return (
    <>
      <table className={styles.tabela}>
        <tbody>
          <tr><td>Saldo anterior</td><td className={styles.num}>{m(d.saldoAnterior)}</td></tr>
        </tbody>
      </table>
      <table className={styles.tabela}>
        <thead>
          <tr>
            <th>Data</th><th>Descrição</th><th>Categoria</th>
            <th className={styles.num}>Entrada</th><th className={styles.num}>Saída</th><th className={styles.num}>Saldo</th>
          </tr>
        </thead>
        <tbody>
          {linhas.length === 0 && <tr><td colSpan={6} className={styles.vazio}>Nenhum lançamento no período.</td></tr>}
          {linhas.map((l) => (
            <tr key={l.id}>
              <td>{formatarDataBR(l.data)}</td>
              <td>{l.descricao}{l.fornecedor ? ` (${l.fornecedor})` : ''}</td>
              <td>{l.categoria || '-'}</td>
              <td className={styles.num}>{Number(l.entrada) ? m(l.entrada) : ''}</td>
              <td className={styles.num}>{Number(l.saida) ? m(l.saida) : ''}</td>
              <td className={styles.num}>{m(l.saldo)}</td>
            </tr>
          ))}
          <tr className={styles.total}>
            <td colSpan={3}>Totais</td>
            <td className={styles.num}>{m(d.totalEntradas)}</td>
            <td className={styles.num}>{m(d.totalSaidas)}</td>
            <td className={styles.num}>{m(d.saldoFinal)}</td>
          </tr>
        </tbody>
      </table>
    </>
  );
}

function Prestacao({ d }: { d: any }) {
  const repasses: any[] = d.repasses || [];
  const despesas: any[] = d.despesasPagas || [];
  const orc: any[] = d.orcamentoXRealizado || [];
  return (
    <>
      <h3 className={styles.subtitulo}>Caixa</h3>
      <BlocoCaixa caixa={d.caixa || {}} />
      <h3 className={styles.subtitulo}>Resultado</h3>
      <Resultado d={d.resultado || {}} />

      <h3 className={styles.subtitulo}>Repasses</h3>
      <table className={styles.tabela}>
        <thead><tr><th>Sentido</th><th>Igreja</th><th>Situação</th><th className={styles.num}>Valor</th></tr></thead>
        <tbody>
          {repasses.length === 0 && <tr><td colSpan={4} className={styles.vazio}>Nenhum repasse no mês.</td></tr>}
          {repasses.map((r, i) => (
            <tr key={i}>
              <td>{r.sentido === 'ENVIADO' ? 'Enviado' : 'Recebido'}</td><td>{r.igreja}</td>
              <td>{r.status}</td><td className={styles.num}>{m(r.valor)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3 className={styles.subtitulo}>Despesas pagas</h3>
      <table className={styles.tabela}>
        <thead><tr><th>Pagamento</th><th>Descrição</th><th>Fornecedor</th><th>Aprovada</th><th className={styles.num}>Valor</th></tr></thead>
        <tbody>
          {despesas.length === 0 && <tr><td colSpan={5} className={styles.vazio}>Nenhuma despesa paga no mês.</td></tr>}
          {despesas.map((x, i) => (
            <tr key={i}>
              <td>{formatarDataBR(x.dataPagamento)}</td><td>{x.descricao}</td><td>{x.fornecedor || '-'}</td>
              <td>{x.aprovada ? 'Sim' : 'Não'}</td><td className={styles.num}>{m(x.valor)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3 className={styles.subtitulo}>Orçamento x realizado</h3>
      <table className={styles.tabela}>
        <thead>
          <tr><th>Categoria</th><th className={styles.num}>Previsto</th><th className={styles.num}>Realizado</th><th className={styles.num}>Diferença</th><th className={styles.num}>%</th></tr>
        </thead>
        <tbody>
          {orc.length === 0 && <tr><td colSpan={5} className={styles.vazio}>Sem orçamento cadastrado para o mês.</td></tr>}
          {orc.map((o, i) => (
            <tr key={i}>
              <td>{o.categoria}</td><td className={styles.num}>{m(o.previsto)}</td><td className={styles.num}>{m(o.realizado)}</td>
              <td className={styles.num}>{m(o.diferenca)}</td>
              <td className={styles.num}>{o.percentual == null ? '-' : `${Number(o.percentual).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

export function mesAbertoPrestacao(r: RelatorioContabil) {
  if (r.tipo !== 'prestacao-contas') return false;
  const f = r.dados?.fechamento;
  return !f || f.status !== 'FECHADO';
}

export default function RelatorioView({ relatorio }: { relatorio: RelatorioContabil }) {
  const d = relatorio.dados || {};
  switch (relatorio.tipo) {
    case 'livro-caixa': return <LivroCaixa d={d} />;
    case 'balancete': return <Balancete d={d} />;
    case 'demonstracao-resultado':
      return (
        <>
          <ListaContas titulo="Receitas" itens={d.receitas || []} total={d.totalReceitas} />
          <ListaContas titulo="Despesas" itens={d.despesas || []} total={d.totalDespesas} />
          <Resultado d={d} />
        </>
      );
    case 'prestacao-contas': return <Prestacao d={d} />;
    default: return null;
  }
}
