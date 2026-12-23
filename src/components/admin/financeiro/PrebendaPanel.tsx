'use client';

import { useCallback, useEffect, useState } from 'react';
import PrebendaObrigacoes from './PrebendaObrigacoes';
import PrebendaBeneficiarios from './PrebendaBeneficiarios';
import PrebendaNovoPagamento from './PrebendaNovoPagamento';
import PrebendaPagamentos from './PrebendaPagamentos';
import PrebendaTabelaFiscal from './PrebendaTabelaFiscal';
import { lerErroPrebenda, qs, type Beneficiario } from './prebenda-comum';
import styles from './prebenda.module.css';

interface Props {
  /** SUPER_ADMIN escolhe a organização (igreja); os demais usam a própria. */
  isMaster?: boolean;
}

export default function PrebendaPanel({ isMaster = false }: Props) {
  const [orgs, setOrgs] = useState<{ id: string; nome: string }[]>([]);
  const [orgSel, setOrgSel] = useState('');
  const [beneficiarios, setBeneficiarios] = useState<Beneficiario[]>([]);
  const [loadingBen, setLoadingBen] = useState(true);
  const [erroBen, setErroBen] = useState('');
  const [versao, setVersao] = useState(0);

  const orgId = isMaster ? orgSel : '';

  useEffect(() => {
    if (!isMaster) return;
    fetch('/api/organizacoes')
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => {
        const lista = Array.isArray(d) ? d : [];
        setOrgs(lista);
        if (lista.length === 1) setOrgSel(lista[0].id);
      })
      .catch(() => setOrgs([]));
  }, [isMaster]);

  const carregarBeneficiarios = useCallback(() => {
    setLoadingBen(true);
    setErroBen('');
    fetch(`/api/financeiro/prebenda/beneficiarios${qs({ organizacaoId: orgId })}`)
      .then(async (r) => {
        if (!r.ok) throw new Error(await lerErroPrebenda(r, 'Erro ao carregar os beneficiários.'));
        return r.json();
      })
      .then((d) => setBeneficiarios(Array.isArray(d) ? d : []))
      .catch((e: Error) => { setBeneficiarios([]); setErroBen(e.message); })
      .finally(() => setLoadingBen(false));
  }, [orgId]);

  useEffect(() => { carregarBeneficiarios(); }, [carregarBeneficiarios]);

  const recarregarTudo = () => setVersao((v) => v + 1);

  return (
    <div>
      <p className={styles.hint}>
        Prebenda pastoral com retenção de IRRF e INSS. Os cálculos são estimativas: confira sempre com o contador.
      </p>

      {isMaster && (
        <div className={styles.row}>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="prebenda-org">Igreja</label>
            <select id="prebenda-org" className={styles.input} value={orgSel} onChange={(e) => setOrgSel(e.target.value)}>
              <option value="">Selecione...</option>
              {orgs.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}
            </select>
          </div>
        </div>
      )}

      <PrebendaObrigacoes orgId={orgId} versao={versao} bloqueado={isMaster && !orgSel} />

      <PrebendaBeneficiarios
        itens={beneficiarios}
        loading={loadingBen}
        erro={erroBen}
        orgId={orgId}
        isMaster={isMaster}
        onChanged={carregarBeneficiarios}
      />

      <PrebendaNovoPagamento beneficiarios={beneficiarios} onRegistrado={recarregarTudo} />

      <PrebendaPagamentos orgId={orgId} isMaster={isMaster} versao={versao} onChanged={recarregarTudo} />

      <PrebendaTabelaFiscal isMaster={isMaster} versao={versao} />
    </div>
  );
}
