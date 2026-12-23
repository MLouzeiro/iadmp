'use client';

import { useEffect, useMemo, useState } from 'react';
import { CalendarClock } from 'lucide-react';
import Badge from '@/components/ui/Badge';
import EmptyState from '@/components/ui/EmptyState';
import { formatarMoeda } from './financeiro-comum';
import { lerErroPrebenda, qs, dataBR, rotuloMes, type Obrigacao } from './prebenda-comum';
import styles from './prebenda.module.css';

interface Props {
  orgId: string;
  versao: number;
  bloqueado?: boolean;
}

export default function PrebendaObrigacoes({ orgId, versao, bloqueado }: Props) {
  const ano = new Date().getFullYear();
  const [itens, setItens] = useState<Obrigacao[]>([]);
  const [aviso, setAviso] = useState('');
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState('');

  useEffect(() => {
    if (bloqueado) { setLoading(false); setItens([]); return; }
    setLoading(true);
    setErro('');
    fetch(`/api/financeiro/obrigacoes${qs({ ano, organizacaoId: orgId })}`)
      .then(async (r) => {
        if (!r.ok) throw new Error(await lerErroPrebenda(r, 'Erro ao carregar as obrigações.'));
        return r.json();
      })
      .then((d) => {
        setItens(Array.isArray(d?.itens) ? d.itens : []);
        setAviso(typeof d?.aviso === 'string' ? d.aviso : '');
      })
      .catch((e: Error) => { setItens([]); setErro(e.message); })
      .finally(() => setLoading(false));
  }, [ano, orgId, versao, bloqueado]);

  // vencimento no mês atual e no seguinte
  const visiveis = useMemo(() => {
    const hoje = new Date();
    const atual = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`;
    const prox = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 1);
    const seguinte = `${prox.getFullYear()}-${String(prox.getMonth() + 1).padStart(2, '0')}`;
    return itens.filter((i) => {
      const m = i.vencimento.slice(0, 7);
      return m === atual || m === seguinte;
    });
  }, [itens]);

  function classeSituacao(s: Obrigacao['situacao']) {
    if (s === 'ATRASADO') return styles.obrAtrasado;
    if (s === 'PENDENTE') return styles.obrPendente;
    if (s === 'RECOLHIDO') return styles.obrOk;
    return '';
  }

  function badge(s: Obrigacao['situacao']) {
    if (s === 'ATRASADO') return <Badge variant="err">Atrasado</Badge>;
    if (s === 'PENDENTE') return <Badge variant="warn">Pendente</Badge>;
    if (s === 'RECOLHIDO') return <Badge variant="ok">Recolhido</Badge>;
    if (s === 'CONFERIR') return <Badge variant="info">Confirme com o contador</Badge>;
    if (s === 'DISPENSADO') return <Badge variant="mut">Dispensado</Badge>;
    return <Badge variant="mut">A vencer</Badge>;
  }

  return (
    <section className={styles.secao} aria-labelledby="prebenda-obrigacoes">
      <div className={styles.secaoHead}>
        <h3 id="prebenda-obrigacoes" className={styles.titulo}>Obrigações do mês</h3>
      </div>

      {bloqueado ? (
        <p className={styles.hint}>Selecione a igreja para ver as obrigações.</p>
      ) : loading ? (
        <div>Carregando obrigações...</div>
      ) : erro ? (
        <p className={styles.error} role="alert">{erro}</p>
      ) : visiveis.length === 0 ? (
        <EmptyState
          icon={<CalendarClock size={26} />}
          title="Nenhuma obrigação encontrada"
          message="Não há vencimentos neste mês nem no próximo."
        />
      ) : (
        <>
          {visiveis.map((o, i) => (
            <div key={`${o.tipo}-${o.referencia}-${i}`} className={`${styles.obrigacao} ${classeSituacao(o.situacao)}`}>
              <span>
                <strong>{o.titulo}</strong>
                <span className={styles.muted}>
                  {' '}· ref. {o.referencia.includes('-') ? rotuloMes(o.referencia) : o.referencia} · vence {dataBR(o.vencimento)}
                </span>
                {o.observacao && <span className={styles.muted}> · {o.observacao}</span>}
              </span>
              <span>
                {o.valor !== null && <strong>{formatarMoeda(o.valor)} </strong>}
                {badge(o.situacao)}
              </span>
            </div>
          ))}
        </>
      )}
      {aviso && !erro && <p className={styles.hint}>{aviso}</p>}
    </section>
  );
}
