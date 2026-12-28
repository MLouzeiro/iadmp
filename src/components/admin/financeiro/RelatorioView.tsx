'use client';

import { formatarMoeda } from '@/lib/formatar';
import { formatarDataBR, formatarDataHora } from '@/lib/datas';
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
      <FechamentosDoPeriodo itens={d.fechamentos || []} />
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
      <FechamentosDoPeriodo itens={d.fechamentos || []} />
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

/** Situação do fechamento do mês: quem fechou, quando, e a reabertura, se houver. */
function FechamentoDoMes({ f }: { f: any }) {
  const fechado = f && f.status === 'FECHADO';
  const reaberto = f && !fechado && f.reabertoEm;
  const situacao = fechado ? 'Fechado' : reaberto ? 'Reaberto (aguardando novo fechamento)' : 'Não fechado';
  return (
    <>
      <table className={styles.tabela} aria-label="Fechamento do mês">
        <tbody>
          <tr><td>Situação</td><td className={styles.num}><strong>{situacao}</strong></td></tr>
          {f?.fechadoEm && (
            <tr><td>{fechado ? 'Fechado em' : 'Fechado anteriormente em'}</td><td className={styles.num}>{formatarDataHora(f.fechadoEm)}</td></tr>
          )}
          {f?.fechadoPor && <tr><td>Fechado por</td><td className={styles.num}>{f.fechadoPor}</td></tr>}
          {reaberto && <tr><td>Reaberto em</td><td className={styles.num}>{formatarDataHora(f.reabertoEm)}</td></tr>}
          {reaberto && f.reabertoPor && <tr><td>Reaberto por</td><td className={styles.num}>{f.reabertoPor}</td></tr>}
          {reaberto && f.motivoReabertura && <tr><td>Motivo da reabertura</td><td className={styles.num}>{f.motivoReabertura}</td></tr>}
        </tbody>
      </table>
      {!fechado && (
        <p className={styles.notaSaldo}>Valores provisórios: o mês pode receber lançamentos até ser fechado.</p>
      )}
    </>
  );
}

/** Fechamento de cada mês do período (livro caixa, demonstração do resultado e balancete). */
function FechamentosDoPeriodo({ itens }: { itens: any[] }) {
  if (!itens.length) return null;
  const algumAberto = itens.some((f) => f.status !== 'FECHADO');
  return (
    <>
      <h3 className={styles.subtitulo}>Fechamento {itens.length > 1 ? 'dos meses' : 'do mês'}</h3>
      <table className={styles.tabela} aria-label="Fechamento dos meses">
        <thead><tr><th>Mês</th><th>Situação</th><th>Fechado em</th><th>Fechado por</th><th>Reabertura</th></tr></thead>
        <tbody>
          {itens.map((f) => {
            const fechado = f.status === 'FECHADO';
            const reaberto = !fechado && !!f.reabertoEm;
            return (
              <tr key={f.anoMes}>
                <td>{rotuloMes(f.anoMes)}</td>
                <td>{fechado ? 'Fechado' : reaberto ? 'Reaberto' : 'Não fechado'}</td>
                <td>{f.fechadoEm ? formatarDataHora(f.fechadoEm) : '-'}</td>
                <td>{f.fechadoPor || '-'}</td>
                <td>
                  {reaberto
                    ? `${formatarDataHora(f.reabertoEm)}${f.reabertoPor ? ` por ${f.reabertoPor}` : ''}${f.motivoReabertura ? ` — ${f.motivoReabertura}` : ''}`
                    : '-'}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {algumAberto && (
        <p className={styles.notaSaldo}>Valores provisórios: meses não fechados podem receber lançamentos até serem fechados.</p>
      )}
    </>
  );
}

/**
 * Saldo inicial e final do mês. Com o mês FECHADO, valem os saldos gravados no
 * fechamento; com o mês aberto, os saldos são calculados pelos lançamentos.
 */
function SaldosDoMes({ d }: { d: any }) {
  const caixa = d.caixa || {};
  const f = d.fechamento;
  const fechado = f && f.status === 'FECHADO';
  const inicial = fechado ? f.saldoInicial : caixa.saldoAnterior;
  const final = fechado ? f.saldoFinal : caixa.saldoFinal;
  const centavos = (v: unknown) => Math.round((Number(v) || 0) * 100);
  const diverge = fechado && (centavos(f.saldoInicial) !== centavos(caixa.saldoAnterior) || centavos(f.saldoFinal) !== centavos(caixa.saldoFinal));
  return (
    <>
      <table className={styles.tabela} aria-label="Saldos do mês">
        <tbody>
          <tr><td>Saldo inicial</td><td className={styles.num}>{m(inicial)}</td></tr>
          <tr><td>(+) Entradas</td><td className={styles.num}>{m(caixa.entradas)}</td></tr>
          <tr><td>(−) Saídas</td><td className={styles.num}>{m(caixa.saidas)}</td></tr>
          <tr className={styles.total}><td>Saldo final</td><td className={styles.num}>{m(final)}</td></tr>
        </tbody>
      </table>
      <p className={styles.notaSaldo}>
        {fechado
          ? `Saldos conforme o fechamento do mês${f.fechadoEm ? ` em ${formatarDataBR(f.fechadoEm)}` : ''}.`
          : 'Mês não fechado: saldos calculados pelos lançamentos e sujeitos a alteração.'}
      </p>
      {diverge && (
        <p className={styles.aviso} role="alert">
          Os lançamentos atuais somam saldo inicial de {m(caixa.saldoAnterior)} e final de {m(caixa.saldoFinal)}, diferente do fechamento. Confira se houve reabertura ou lançamento em mês anterior.
        </p>
      )}
    </>
  );
}

function Prestacao({ d }: { d: any }) {
  const repasses: any[] = d.repasses || [];
  const despesas: any[] = d.despesasPagas || [];
  const orc: any[] = d.orcamentoXRealizado || [];
  return (
    <>
      <h3 className={styles.subtitulo}>Fechamento do mês</h3>
      <FechamentoDoMes f={d.fechamento} />
      <h3 className={styles.subtitulo}>Saldos do mês</h3>
      <SaldosDoMes d={d} />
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
          <FechamentosDoPeriodo itens={d.fechamentos || []} />
          <ListaContas titulo="Receitas" itens={d.receitas || []} total={d.totalReceitas} />
          <ListaContas titulo="Despesas" itens={d.despesas || []} total={d.totalDespesas} />
          <Resultado d={d} />
        </>
      );
    case 'prestacao-contas': return <Prestacao d={d} />;
    default: return null;
  }
}
