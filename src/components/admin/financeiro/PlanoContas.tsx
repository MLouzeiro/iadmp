'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Pencil, Ban, RotateCcw, BookOpen } from 'lucide-react';
import Button from '@/components/ui/Button';
import Badge from '@/components/ui/Badge';
import Modal, { ModalField } from '@/components/ui/Modal';
import EmptyState from '@/components/ui/EmptyState';
import { TableWrap } from '@/components/ui/KpiCard';
import { useToast } from '@/components/ui/Toast';
import { lerErro } from './financeiro-comum';
import styles from './fechamento.module.css';

export interface ContaContabil {
  id: string;
  codigo: string;
  nome: string;
  tipo: 'RECEITA' | 'DESPESA' | 'ATIVO' | 'PASSIVO';
  paiId: string | null;
  ativo: boolean;
  totalCategorias: number;
}

const TIPOS = [
  { value: 'RECEITA', label: 'Receita' },
  { value: 'DESPESA', label: 'Despesa' },
  { value: 'ATIVO', label: 'Ativo' },
  { value: 'PASSIVO', label: 'Passivo' },
];

function chaveCodigo(c: string) {
  return c.split('.').map((p) => p.padStart(6, '0')).join('.');
}

const FORM_VAZIO = { codigo: '', nome: '', tipo: 'RECEITA', paiId: '' };

export default function PlanoContas() {
  const { toast, confirm } = useToast();
  const [contas, setContas] = useState<ContaContabil[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editando, setEditando] = useState<ContaContabil | null>(null);
  const [form, setForm] = useState(FORM_VAZIO);

  const carregar = useCallback(() => {
    setLoading(true);
    setErro('');
    fetch('/api/financeiro/contas')
      .then(async (r) => {
        if (!r.ok) throw new Error(await lerErro(r, 'Erro ao carregar o plano de contas.'));
        return r.json();
      })
      .then((d) => setContas(Array.isArray(d) ? d : []))
      .catch((e: Error) => { setContas([]); setErro(e.message); })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { carregar(); }, [carregar]);

  const ordenadas = useMemo(
    () => [...contas].sort((a, b) => chaveCodigo(a.codigo).localeCompare(chaveCodigo(b.codigo))),
    [contas],
  );

  const criarPadrao = async () => {
    const res = await fetch('/api/financeiro/contas/padrao', { method: 'POST' });
    if (res.ok) {
      const d = await res.json().catch(() => ({}));
      toast(`Plano de contas criado (${d.criadas ?? 0} contas).`, 'ok');
      carregar();
    } else {
      toast(await lerErro(res, 'Erro ao criar o plano de contas.'), 'err');
    }
  };

  const openNova = () => {
    setEditando(null);
    setForm(FORM_VAZIO);
    setModalOpen(true);
  };

  const openEditar = (c: ContaContabil) => {
    setEditando(c);
    setForm({ codigo: c.codigo, nome: c.nome, tipo: c.tipo, paiId: c.paiId || '' });
    setModalOpen(true);
  };

  const salvar = async () => {
    if (!form.codigo.trim() || !form.nome.trim()) {
      toast('Preencha código e nome.', 'warn');
      return;
    }
    const payload: Record<string, unknown> = {
      codigo: form.codigo.trim(),
      nome: form.nome.trim(),
      tipo: form.tipo,
    };
    if (editando) payload.paiId = form.paiId || null;
    else if (form.paiId) payload.paiId = form.paiId;

    const res = await fetch(editando ? `/api/financeiro/contas/${editando.id}` : '/api/financeiro/contas', {
      method: editando ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      toast(editando ? 'Conta atualizada.' : 'Conta criada.', 'ok');
      setModalOpen(false);
      carregar();
    } else {
      toast(await lerErro(res, 'Erro ao salvar a conta.'), 'err');
    }
  };

  const alterarAtivo = async (c: ContaContabil, ativo: boolean) => {
    const res = await fetch(`/api/financeiro/contas/${c.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ativo }),
    });
    if (res.ok) {
      toast(ativo ? 'Conta reativada.' : 'Conta inativada.', 'ok');
      carregar();
    } else {
      toast(await lerErro(res, 'Erro ao atualizar a conta.'), 'err');
    }
  };

  const inativar = (c: ContaContabil) => {
    confirm(`Inativar a conta ${c.codigo} - ${c.nome}?`, () => alterarAtivo(c, false), {
      title: 'Inativar conta', danger: true,
    });
  };

  const campos: ModalField[] = [
    { name: 'codigo', label: 'Código', value: form.codigo, required: true, placeholder: 'Ex: 3.6' },
    { name: 'tipo', label: 'Tipo', type: 'select', value: form.tipo, options: TIPOS },
    { name: 'nome', label: 'Nome', value: form.nome, required: true, full: true },
    {
      name: 'paiId', label: 'Conta pai', type: 'select', value: form.paiId, full: true,
      options: [
        { value: '', label: 'Nenhuma (conta raiz)' },
        ...ordenadas
          .filter((c) => c.id !== editando?.id)
          .map((c) => ({ value: c.id, label: `${c.codigo} - ${c.nome}` })),
      ],
    },
  ];

  const profundidade = (c: ContaContabil) => c.codigo.split('.').length - 1;

  return (
    <div>
      <div className={styles.toolbar}>
        <span className={styles.spacer} />
        <Button icon={<Plus size={16} />} size="sm" onClick={openNova}>Nova conta</Button>
      </div>

      {erro && <p className={styles.error} role="alert">{erro}</p>}

      {loading ? (
        <div>Carregando plano de contas...</div>
      ) : ordenadas.length === 0 ? (
        <EmptyState
          icon={<BookOpen size={30} />}
          title="Nenhuma conta encontrada"
          message="Crie o plano de contas padrão para começar a classificar as categorias."
          action={<Button size="sm" onClick={criarPadrao}>Criar plano de contas padrão</Button>}
        />
      ) : (
        <TableWrap>
          <thead>
            <tr>
              <th>Código</th>
              <th>Nome</th>
              <th>Tipo</th>
              <th className={styles.right}>Categorias</th>
              <th>Situação</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {ordenadas.map((c) => (
              <tr key={c.id} className={c.ativo ? undefined : styles.inativa}>
                <td className={styles.mono}>{c.codigo}</td>
                <td style={{ paddingLeft: `${0.75 + profundidade(c) * 1.1}rem` }}>{c.nome}</td>
                <td>{TIPOS.find((t) => t.value === c.tipo)?.label ?? c.tipo}</td>
                <td className={styles.right}>{c.totalCategorias}</td>
                <td><Badge variant={c.ativo ? 'ok' : 'mut'}>{c.ativo ? 'Ativa' : 'Inativa'}</Badge></td>
                <td>
                  <div className={styles.actions}>
                    <Button size="sm" variant="secondary" icon={<Pencil size={14} />} onClick={() => openEditar(c)}>Editar</Button>
                    {c.ativo ? (
                      <Button size="sm" variant="danger" icon={<Ban size={14} />} onClick={() => inativar(c)}>Inativar</Button>
                    ) : (
                      <Button size="sm" variant="secondary" icon={<RotateCcw size={14} />} onClick={() => alterarAtivo(c, true)}>Reativar</Button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}

      <Modal
        open={modalOpen}
        title={editando ? 'Editar conta' : 'Nova conta'}
        description="A conta filha deve ter código prefixado pelo pai e o mesmo tipo."
        fields={campos}
        values={form as unknown as Record<string, string | number | boolean>}
        onChange={(n, v) => setForm((p) => ({ ...p, [n]: String(v) }))}
        onClose={() => setModalOpen(false)}
        onSave={salvar}
        saveLabel={editando ? 'Salvar alterações' : 'Criar conta'}
      />
    </div>
  );
}
