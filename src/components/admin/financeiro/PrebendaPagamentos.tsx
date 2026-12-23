'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Receipt, Landmark, XCircle } from 'lucide-react';
import Button from '@/components/ui/Button';
import Badge from '@/components/ui/Badge';
import Modal from '@/components/ui/Modal';
import EmptyState from '@/components/ui/EmptyState';
import { TableWrap } from '@/components/ui/KpiCard';
import { useToast } from '@/components/ui/Toast';
import { formatarMoeda } from './financeiro-comum';
import { lerErroPrebenda, qs, dataBR, rotuloMes, anoMesDeIso, type PagamentoPrebenda } from './prebenda-comum';
import styles from './prebenda.module.css';

interface Props {
  orgId: string;
  isMaster: boolean;
  versao: number;
  onChanged: () => void;
}

function somar(lista: PagamentoPrebenda[], campo: 'valorBruto' | 'inss' | 'baseCalculo' | 'irrf' | 'liquido') {
  return lista.filter((p) => p.status !== 'CANCELADO').reduce((s, p) => s + (Number(p[campo]) || 0), 0);
}

export default function PrebendaPagamentos({ orgId, isMaster, versao, onChanged }: Props) {
  const { toast } = useToast();
  const [ano, setAno] = useState(new Date().getFullYear());
  const [itens, setItens] = useState<PagamentoPrebenda[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState('');
  const [darfMes, setDarfMes] = useState<string | null>(null);
  const [darfData, setDarfData] = useState('');
  const [darfErro, setDarfErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [cancelando, setCancelando] = useState<PagamentoPrebenda | null>(null);
  const [motivo, setMotivo] = useState('');
  const [motivoErro, setMotivoErro] = useState('');

  const carregar = useCallback(() => {
    setLoading(true);
    setErro('');
    fetch(`/api/financeiro/prebenda/pagamentos${qs({ ano, organizacaoId: orgId })}`)
      .then(async (r) => {
        if (!r.ok) throw new Error(await lerErroPrebenda(r, 'Erro ao carregar os pagamentos.'));
        return r.json();
      })
      .then((d) => setItens(Array.isArray(d) ? d : []))
      .catch((e: Error) => { setItens([]); setErro(e.message); })
      .finally(() => setLoading(false));
  }, [ano, orgId]);

  useEffect(() => { carregar(); }, [carregar, versao]);

  const grupos = useMemo(() => {
    const m = new Map<string, PagamentoPrebenda[]>();
    for (const p of itens) {
      const k = anoMesDeIso(p.dataPagamento);
      m.set(k, [...(m.get(k) ?? []), p]);
    }
    return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [itens]);

  const cancelar = (p: PagamentoPrebenda) => {
    setCancelando(p);
    setMotivo('');
    setMotivoErro('');
  };

  const confirmarCancelamento = async () => {
    if (!cancelando) return;
    if (motivo.length > 500) { setMotivoErro('O motivo pode ter no máximo 500 caracteres.'); return; }
    setEnviando(true);
    try {
      const res = await fetch(`/api/financeiro/prebenda/pagamentos/${cancelando.id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(motivo.trim() ? { motivo: motivo.trim() } : {}),
      });
      if (res.ok) {
        toast('Pagamento cancelado.', 'ok');
        setCancelando(null);
        onChanged();
      } else {
        setMotivoErro(await lerErroPrebenda(res, 'Erro ao cancelar o pagamento.'));
      }
    } finally {
      setEnviando(false);
    }
  };

  const abrirDarf = (mes: string) => {
    setDarfMes(mes);
    setDarfData('');
    setDarfErro('');
  };

  const confirmarDarf = async () => {
    if (!darfMes) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(darfData)) { setDarfErro('Informe a data em que o DARF foi pago.'); return; }
    setEnviando(true);
    try {
      const body: Record<string, string> = { mesPagamento: darfMes, dataRecolhimento: darfData };
      if (isMaster && orgId) body.organizacaoId = orgId;
      const res = await fetch('/api/financeiro/prebenda/recolhimentos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (res.ok) {
        const d = await res.json().catch(() => ({}));
        toast(`DARF registrado: ${d.quantidade ?? 0} pagamento(s), total ${formatarMoeda(d.total ?? 0)}.`, 'ok');
        setDarfMes(null);
        onChanged();
      } else {
        setDarfErro(await lerErroPrebenda(res, 'Erro ao registrar o recolhimento.'));
        if (res.status === 409) carregar();
      }
    } finally {
      setEnviando(false);
    }
  };

  return (
    <section className={styles.secao} aria-labelledby="prebenda-pagamentos">
      <div className={styles.secaoHead}>
        <h3 id="prebenda-pagamentos" className={styles.titulo}>Pagamentos do ano</h3>
        <div className={styles.field} style={{ minWidth: 120 }}>
          <label className={styles.label} htmlFor="prebenda-ano">Ano</label>
          <select id="prebenda-ano" className={styles.input} value={ano} onChange={(e) => setAno(Number(e.target.value))}>
            {Array.from({ length: 6 }, (_, i) => new Date().getFullYear() - i).map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
        </div>
      </div>

      {erro && <p className={styles.error} role="alert">{erro}</p>}

      {loading ? (
        <div>Carregando pagamentos...</div>
      ) : itens.length === 0 && !erro ? (
        <EmptyState
          icon={<Receipt size={28} />}
          title="Nenhum pagamento encontrado"
          message={`Nenhuma prebenda foi paga em ${ano}.`}
        />
      ) : itens.length > 0 ? (
        <>
          {grupos.map(([mes, lista]) => {
            const temPago = lista.some((p) => p.status === 'PAGO');
            return (
              <div key={mes} className={styles.grupo}>
                <div className={styles.grupoHead}>
                  <span>{rotuloMes(mes)}</span>
                  {temPago && (
                    <Button size="sm" variant="secondary" icon={<Landmark size={14} />} onClick={() => abrirDarf(mes)}>
                      Registrar DARF pago
                    </Button>
                  )}
                </div>
                <TableWrap>
                  <thead>
                    <tr>
                      <th>Beneficiário</th>
                      <th>Competência</th>
                      <th>Pagamento</th>
                      <th className={styles.right}>Bruto</th>
                      <th className={styles.right}>INSS</th>
                      <th className={styles.right}>Base</th>
                      <th className={styles.right}>IRRF</th>
                      <th className={styles.right}>Líquido</th>
                      <th>Status</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {lista.map((p) => (
                      <tr key={p.id} className={p.status === 'CANCELADO' ? styles.inativo : ''}>
                        <td>{p.beneficiario.nome}</td>
                        <td>{rotuloMes(p.competencia)}</td>
                        <td>{dataBR(p.dataPagamento)}</td>
                        <td className={styles.right}>{formatarMoeda(p.valorBruto)}</td>
                        <td className={styles.right}>{formatarMoeda(p.inss)}</td>
                        <td className={styles.right}>{formatarMoeda(p.baseCalculo)}</td>
                        <td className={styles.right}>{formatarMoeda(p.irrf)}</td>
                        <td className={styles.right}><strong>{formatarMoeda(p.liquido)}</strong></td>
                        <td>
                          {p.status === 'CANCELADO' ? (
                            <>
                              <Badge variant="err">Cancelado</Badge>
                              {p.motivoCancelamento && <div className={styles.muted}>Motivo: {p.motivoCancelamento}</div>}
                            </>
                          ) : p.status === 'RECOLHIDO'
                            ? <Badge variant="ok">Recolhido{p.recolhidoEm ? ` em ${dataBR(p.recolhidoEm)}` : ''}</Badge>
                            : <Badge variant="warn">Pago (a recolher)</Badge>}
                        </td>
                        <td className={styles.right}>
                          {p.status === 'PAGO' && (
                            <Button
                              size="sm"
                              variant="danger"
                              icon={<XCircle size={14} />}
                              aria-label={`Cancelar pagamento de ${p.beneficiario.nome} (${rotuloMes(p.competencia)})`}
                              onClick={() => cancelar(p)}
                            />
                          )}
                        </td>
                      </tr>
                    ))}
                    <tr className={styles.totais}>
                      <td colSpan={3}>Total do mês</td>
                      <td className={styles.right}>{formatarMoeda(somar(lista, 'valorBruto'))}</td>
                      <td className={styles.right}>{formatarMoeda(somar(lista, 'inss'))}</td>
                      <td className={styles.right}>{formatarMoeda(somar(lista, 'baseCalculo'))}</td>
                      <td className={styles.right}>{formatarMoeda(somar(lista, 'irrf'))}</td>
                      <td className={styles.right}>{formatarMoeda(somar(lista, 'liquido'))}</td>
                      <td colSpan={2}></td>
                    </tr>
                  </tbody>
                </TableWrap>
              </div>
            );
          })}
          <TableWrap>
            <tbody>
              <tr className={styles.totais}>
                <td>Total de {ano}</td>
                <td className={styles.right}>Bruto {formatarMoeda(somar(itens, 'valorBruto'))}</td>
                <td className={styles.right}>INSS {formatarMoeda(somar(itens, 'inss'))}</td>
                <td className={styles.right}>IRRF {formatarMoeda(somar(itens, 'irrf'))}</td>
                <td className={styles.right}>Líquido {formatarMoeda(somar(itens, 'liquido'))}</td>
              </tr>
            </tbody>
          </TableWrap>
        </>
      ) : null}

      <Modal
        open={!!cancelando}
        title="Cancelar pagamento"
        description={cancelando ? `Pagamento de ${cancelando.beneficiario.nome} (${rotuloMes(cancelando.competencia)}). O lançamento no caixa será desfeito e o registro ficará como cancelado.` : undefined}
        onClose={() => setCancelando(null)}
        onSave={confirmarCancelamento}
        saveLabel={enviando ? 'Cancelando...' : 'Cancelar pagamento'}
        saveDisabled={enviando}
        danger
        size="sm"
      >
        <label className={styles.label} htmlFor="cancel-motivo">Motivo (opcional, até 500 caracteres)</label>
        <textarea id="cancel-motivo" className={styles.textarea} maxLength={500} value={motivo} onChange={(e) => { setMotivo(e.target.value); setMotivoErro(''); }} />
        {motivoErro && <p className={styles.formError} role="alert">{motivoErro}</p>}
      </Modal>

      <Modal
        open={!!darfMes}
        title={darfMes ? `Registrar DARF pago de ${rotuloMes(darfMes)}` : 'Registrar DARF pago'}
        description="Marca os pagamentos do mês como recolhidos e lança a saída do DARF no caixa."
        onClose={() => setDarfMes(null)}
        onSave={confirmarDarf}
        saveLabel={enviando ? 'Registrando...' : 'Registrar'}
        saveDisabled={enviando}
        size="sm"
      >
        <label className={styles.label} htmlFor="darf-data">Data do pagamento do DARF</label>
        <input id="darf-data" type="date" className={styles.input} value={darfData} onChange={(e) => { setDarfData(e.target.value); setDarfErro(''); }} />
        {darfErro && <p className={styles.formError} role="alert">{darfErro}</p>}
      </Modal>
    </section>
  );
}
