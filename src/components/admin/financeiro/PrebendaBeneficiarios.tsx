'use client';

import { useState } from 'react';
import { Plus, Pencil, Users, FileText } from 'lucide-react';
import Button from '@/components/ui/Button';
import Badge from '@/components/ui/Badge';
import Modal from '@/components/ui/Modal';
import EmptyState from '@/components/ui/EmptyState';
import { TableWrap } from '@/components/ui/KpiCard';
import { useToast } from '@/components/ui/Toast';
import { formatarMoeda } from './financeiro-comum';
import { lerErroPrebenda, type Beneficiario } from './prebenda-comum';
import styles from './prebenda.module.css';

interface Props {
  itens: Beneficiario[];
  loading: boolean;
  erro: string;
  orgId: string;
  isMaster: boolean;
  onChanged: () => void;
}

interface FormState {
  nome: string;
  cpf: string;
  tipo: 'PASTOR' | 'AUTONOMO';
  dependentes: string;
  reterInss: boolean;
  valorPadrao: string;
  ativo: boolean;
}

const VAZIO: FormState = { nome: '', cpf: '', tipo: 'PASTOR', dependentes: '0', reterInss: false, valorPadrao: '', ativo: true };

function mascararCpf(v: string): string {
  const d = v.replace(/\D/g, '').slice(0, 11);
  return d
    .replace(/^(\d{3})(\d)/, '$1.$2')
    .replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1-$2');
}

export default function PrebendaBeneficiarios({ itens, loading, erro, orgId, isMaster, onChanged }: Props) {
  const { toast } = useToast();
  const [aberto, setAberto] = useState(false);
  const [editando, setEditando] = useState<Beneficiario | null>(null);
  const [form, setForm] = useState<FormState>(VAZIO);
  const [formErro, setFormErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [anoInforme, setAnoInforme] = useState(new Date().getFullYear() - 1);

  const abrirNovo = () => {
    setEditando(null);
    setForm(VAZIO);
    setFormErro('');
    setAberto(true);
  };

  const abrirEditar = (b: Beneficiario) => {
    setEditando(b);
    setForm({
      nome: b.nome,
      cpf: b.cpf,
      tipo: b.tipo,
      dependentes: String(b.dependentes),
      reterInss: b.reterInss,
      valorPadrao: b.valorPadrao !== null && b.valorPadrao !== undefined ? String(b.valorPadrao) : '',
      ativo: b.ativo,
    });
    setFormErro('');
    setAberto(true);
  };

  const salvar = async () => {
    if (form.nome.trim().length < 3) { setFormErro('Informe o nome do beneficiário.'); return; }
    if (!editando && form.cpf.replace(/\D/g, '').length !== 11) { setFormErro('Informe um CPF com 11 dígitos.'); return; }
    const dependentes = Number(form.dependentes || 0);
    if (!Number.isInteger(dependentes) || dependentes < 0) { setFormErro('Dependentes deve ser um número inteiro (0 ou mais).'); return; }
    const valor = form.valorPadrao.trim() === '' ? null : Number(form.valorPadrao);
    if (valor !== null && (!Number.isFinite(valor) || valor < 0)) { setFormErro('Valor padrão inválido.'); return; }

    setEnviando(true);
    setFormErro('');
    try {
      let res: Response;
      if (editando) {
        res = await fetch(`/api/financeiro/prebenda/beneficiarios/${editando.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            nome: form.nome.trim(),
            tipo: form.tipo,
            dependentes,
            reterInss: form.reterInss,
            valorPadrao: valor,
            ativo: form.ativo,
          }),
        });
      } else {
        const body: Record<string, unknown> = {
          nome: form.nome.trim(),
          cpf: form.cpf.replace(/\D/g, ''),
          tipo: form.tipo,
          dependentes,
          reterInss: form.reterInss,
          valorPadrao: valor,
        };
        if (isMaster && orgId) body.organizacaoId = orgId;
        res = await fetch('/api/financeiro/prebenda/beneficiarios', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
      }
      if (res.ok) {
        toast(editando ? 'Beneficiário atualizado.' : 'Beneficiário cadastrado.', 'ok');
        setAberto(false);
        onChanged();
      } else {
        setFormErro(await lerErroPrebenda(res, 'Erro ao salvar o beneficiário.'));
      }
    } finally {
      setEnviando(false);
    }
  };

  return (
    <section className={styles.secao} aria-labelledby="prebenda-benef">
      <div className={styles.secaoHead}>
        <h3 id="prebenda-benef" className={styles.titulo}>Beneficiários</h3>
        <div className={styles.row} style={{ marginBottom: 0 }}>
          <div className={styles.field} style={{ minWidth: 120 }}>
            <label className={styles.label} htmlFor="prebenda-ano-informe">Ano do informe</label>
            <select
              id="prebenda-ano-informe"
              className={styles.input}
              value={anoInforme}
              onChange={(e) => setAnoInforme(Number(e.target.value))}
            >
              {Array.from({ length: 6 }, (_, i) => new Date().getFullYear() - i).map((a) => (
                <option key={a} value={a}>{a}</option>
              ))}
            </select>
          </div>
          <Button size="sm" icon={<Plus size={15} />} onClick={abrirNovo}>Novo beneficiário</Button>
        </div>
      </div>

      {erro && <p className={styles.error} role="alert">{erro}</p>}

      {loading ? (
        <div>Carregando beneficiários...</div>
      ) : itens.length === 0 && !erro ? (
        <EmptyState
          icon={<Users size={28} />}
          title="Nenhum beneficiário encontrado"
          message="Cadastre o pastor ou autônomo que recebe prebenda."
          action={<Button size="sm" icon={<Plus size={15} />} onClick={abrirNovo}>Novo beneficiário</Button>}
        />
      ) : itens.length > 0 ? (
        <TableWrap>
          <thead>
            <tr>
              <th>Nome</th>
              <th>CPF</th>
              <th>Tipo</th>
              <th className={styles.right}>Dep.</th>
              <th>INSS</th>
              <th className={styles.right}>Valor padrão</th>
              <th>Situação</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {itens.map((b) => (
              <tr key={b.id} className={b.ativo ? '' : styles.inativo}>
                <td>{b.nome}</td>
                <td className={styles.mono}>{b.cpf}</td>
                <td>{b.tipo === 'PASTOR' ? 'Pastor' : 'Autônomo'}</td>
                <td className={styles.right}>{b.dependentes}</td>
                <td>{b.reterInss ? 'Retém' : 'Não retém'}</td>
                <td className={styles.right}>{b.valorPadrao !== null && b.valorPadrao !== undefined ? formatarMoeda(b.valorPadrao) : '—'}</td>
                <td>{b.ativo ? <Badge variant="ok">Ativo</Badge> : <Badge variant="mut">Inativo</Badge>}</td>
                <td>
                  <div className={styles.actions}>
                    <a
                      href={`/admin/financeiro/prebenda/informe?ano=${anoInforme}&beneficiarioId=${b.id}`}
                      style={{ textDecoration: 'none' }}
                    >
                      <Button size="sm" variant="secondary" icon={<FileText size={14} />} type="button">
                        Informe de rendimentos
                      </Button>
                    </a>
                    <Button size="sm" variant="secondary" icon={<Pencil size={14} />} onClick={() => abrirEditar(b)}>
                      Editar
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      ) : null}

      <Modal
        open={aberto}
        title={editando ? 'Editar beneficiário' : 'Novo beneficiário'}
        onClose={() => setAberto(false)}
        onSave={salvar}
        saveLabel={enviando ? 'Salvando...' : 'Salvar'}
        saveDisabled={enviando}
      >
        <div className={styles.gridForm}>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="ben-nome">Nome</label>
            <input id="ben-nome" className={styles.input} value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} />
          </div>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="ben-cpf">CPF</label>
            <input
              id="ben-cpf"
              className={styles.input}
              value={form.cpf}
              disabled={!!editando}
              placeholder="000.000.000-00"
              onChange={(e) => setForm({ ...form, cpf: mascararCpf(e.target.value) })}
            />
            {editando && (
              <span className={styles.help}>O CPF não pode ser alterado. Para corrigi-lo, inative este cadastro e crie outro.</span>
            )}
          </div>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="ben-tipo">Tipo</label>
            <select id="ben-tipo" className={styles.input} value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value as FormState['tipo'] })}>
              <option value="PASTOR">Pastor</option>
              <option value="AUTONOMO">Autônomo</option>
            </select>
          </div>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="ben-dep">Dependentes</label>
            <input id="ben-dep" type="number" min={0} step={1} className={styles.input} value={form.dependentes} onChange={(e) => setForm({ ...form, dependentes: e.target.value })} />
          </div>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="ben-valor">Valor padrão (R$, opcional)</label>
            <input id="ben-valor" type="number" min={0} step="0.01" className={styles.input} value={form.valorPadrao} onChange={(e) => setForm({ ...form, valorPadrao: e.target.value })} />
          </div>
        </div>
        <label className={styles.checkRow}>
          <input type="checkbox" checked={form.reterInss} onChange={(e) => setForm({ ...form, reterInss: e.target.checked })} />
          Reter INSS
        </label>
        <p className={styles.help}>
          Reter INSS de contribuinte individual (normalmente para autônomos; para pastor, confirme com o contador).
        </p>
        {editando && (
          <label className={styles.checkRow}>
            <input type="checkbox" checked={form.ativo} onChange={(e) => setForm({ ...form, ativo: e.target.checked })} />
            Cadastro ativo
          </label>
        )}
        {formErro && <p className={styles.formError} role="alert">{formErro}</p>}
      </Modal>
    </section>
  );
}

