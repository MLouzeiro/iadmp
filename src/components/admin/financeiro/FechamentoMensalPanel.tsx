'use client';

import type { ReactNode } from 'react';
import Panel from '@/components/ui/Panel';
import Badge from '@/components/ui/Badge';
import { formatarDataHora } from '@/lib/datas';
import styles from './saude.module.css';

export interface FechamentoResumo {
  ultimoFechado: { anoMes: string; fechadoEm: string | null; fechadoPor: string | null } | null;
  pendentes: { anoMes: string; reaberto: boolean; reabertoEm: string | null; reabertoPor: string | null; motivoReabertura: string | null }[];
}

const MESES_CURTOS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const rotuloMes = (anoMes: string) => {
  const [a, m] = anoMes.split('-');
  return `${MESES_CURTOS[Number(m) - 1] ?? m}/${a}`;
};

/** Situação do fechamento mensal da igreja: último mês fechado e meses anteriores em aberto. */
export default function FechamentoMensalPanel({ f, acao }: { f: FechamentoResumo | null | undefined; acao?: ReactNode }) {
  return (
    <Panel title="Fechamento mensal" actions={acao} bodyClassName={styles.panelBody}>
      {!f ? (
        <p className={styles.vazio}>Selecione uma igreja para ver a situação do fechamento mensal.</p>
      ) : (
        <>
          <p>
            {f.ultimoFechado ? (
              <>
                Último mês fechado: <strong>{rotuloMes(f.ultimoFechado.anoMes)}</strong>
                {f.ultimoFechado.fechadoEm && <> em {formatarDataHora(f.ultimoFechado.fechadoEm)}</>}
                {f.ultimoFechado.fechadoPor && <> por {f.ultimoFechado.fechadoPor}</>}.
              </>
            ) : (
              <>Nenhum mês fechado nos últimos 12 meses.</>
            )}
          </p>
          {f.pendentes.length === 0 ? (
            <p><Badge variant="ok">Em dia</Badge> Todos os meses anteriores com movimento estão fechados.</p>
          ) : (
            <table className={styles.miniTable} aria-label="Meses sem fechamento">
              <thead><tr><th>Mês</th><th>Situação</th><th>Reabertura</th></tr></thead>
              <tbody>
                {f.pendentes.map((p) => (
                  <tr key={p.anoMes}>
                    <td>{rotuloMes(p.anoMes)}</td>
                    <td><Badge variant="warn">{p.reaberto ? 'Reaberto' : 'Não fechado'}</Badge></td>
                    <td>
                      {p.reaberto
                        ? `${p.reabertoEm ? formatarDataHora(p.reabertoEm) : ''}${p.reabertoPor ? ` por ${p.reabertoPor}` : ''}${p.motivoReabertura ? ` — ${p.motivoReabertura}` : ''}`
                        : '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className={styles.aviso}>Meses sem fechamento podem receber lançamentos e alterar os indicadores.</p>
        </>
      )}
    </Panel>
  );
}
