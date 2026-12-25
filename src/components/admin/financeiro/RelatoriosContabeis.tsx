'use client';

import { useEffect, useState } from 'react';
import { FileText, Printer } from 'lucide-react';
import Button from '@/components/ui/Button';
import { lerErro } from './financeiro-comum';
import RelatorioView, {
  TIPOS_RELATORIO,
  mesAbertoPrestacao,
  periodoTexto,
  tituloRelatorio,
  type RelatorioContabil,
  type TipoRelatorio,
} from './RelatorioView';
import fech from './fechamento.module.css';
import styles from './relatorios.module.css';

interface Props {
  isMaster?: boolean;
}

function mesAtual() {
  return new Date().toISOString().slice(0, 7);
}

export default function RelatoriosContabeis({ isMaster = false }: Props) {
  const [orgs, setOrgs] = useState<{ id: string; nome: string }[]>([]);
  const [orgSel, setOrgSel] = useState('');
  const [tipo, setTipo] = useState<TipoRelatorio>('livro-caixa');
  const [inicio, setInicio] = useState(mesAtual());
  const [fim, setFim] = useState(mesAtual());
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState('');
  const [rel, setRel] = useState<RelatorioContabil | null>(null);

  useEffect(() => {
    if (!isMaster) return;
    fetch('/api/organizacoes')
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => setOrgs(Array.isArray(d) ? d : d?.organizacoes || []))
      .catch(() => setOrgs([]));
  }, [isMaster]);

  const unico = tipo === 'prestacao-contas';

  function parametros() {
    const p = new URLSearchParams({ tipo, inicio });
    if (!unico) p.set('fim', fim);
    if (isMaster && orgSel) p.set('organizacaoId', orgSel);
    return p;
  }

  function validar(): string {
    if (!inicio) return 'Selecione o mês inicial.';
    if (!unico && !fim) return 'Selecione o mês final.';
    if (!unico && fim < inicio) return 'O mês final deve ser igual ou posterior ao inicial.';
    if (isMaster && !orgSel) return 'Selecione a igreja.';
    return '';
  }

  async function gerar() {
    const v = validar();
    if (v) { setErro(v); return; }
    setLoading(true);
    setErro('');
    setRel(null);
    try {
      const res = await fetch(`/api/financeiro/relatorios/contabeis?${parametros().toString()}`);
      if (!res.ok) throw new Error(await lerErro(res, 'Erro ao gerar o relatório.'));
      setRel(await res.json());
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao gerar o relatório.');
    } finally {
      setLoading(false);
    }
  }

  function imprimir() {
    const v = validar();
    if (v) { setErro(v); return; }
    window.open(`/admin/financeiro/relatorios/imprimir?${parametros().toString()}`, '_blank');
  }

  return (
    <div>
      <p className={fech.hint}>
        Relatórios contábeis do regime de caixa. Escolha o tipo e o período (até 24 meses) e clique em Gerar.
      </p>

      <div className={fech.toolbar}>
        {isMaster && (
          <div className={fech.field}>
            <label className={fech.label} htmlFor="rc-igreja">Igreja</label>
            <select id="rc-igreja" className={fech.input} value={orgSel} onChange={(e) => setOrgSel(e.target.value)}>
              <option value="">Selecione...</option>
              {orgs.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}
            </select>
          </div>
        )}
        <div className={fech.field}>
          <label className={fech.label} htmlFor="rc-tipo">Relatório</label>
          <select id="rc-tipo" className={fech.input} value={tipo} onChange={(e) => setTipo(e.target.value as TipoRelatorio)}>
            {TIPOS_RELATORIO.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
        </div>
        <div className={fech.field}>
          <label className={fech.label} htmlFor="rc-inicio">{unico ? 'Mês' : 'Mês inicial'}</label>
          <input id="rc-inicio" type="month" className={fech.input} value={inicio} onChange={(e) => setInicio(e.target.value)} />
        </div>
        {!unico && (
          <div className={fech.field}>
            <label className={fech.label} htmlFor="rc-fim">Mês final</label>
            <input id="rc-fim" type="month" className={fech.input} value={fim} onChange={(e) => setFim(e.target.value)} />
          </div>
        )}
        <Button icon={<FileText size={15} />} onClick={gerar} disabled={loading}>
          {loading ? 'Gerando...' : 'Gerar'}
        </Button>
        <Button variant="secondary" icon={<Printer size={15} />} onClick={imprimir}>Imprimir</Button>
      </div>

      {erro && <p className={fech.error} role="alert">{erro}</p>}

      {rel && (
        <div>
          <h2 className={styles.subtitulo}>
            {tituloRelatorio(rel.tipo)} - {rel.organizacao.nome} - {periodoTexto(rel)}
          </h2>
          {mesAbertoPrestacao(rel) && (
            <p className={styles.aviso} role="status">
              Atenção: este mês ainda não está fechado. Os valores podem mudar até o fechamento.
            </p>
          )}
          <RelatorioView relatorio={rel} />
        </div>
      )}
    </div>
  );
}
