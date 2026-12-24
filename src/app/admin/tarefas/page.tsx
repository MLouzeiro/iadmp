'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSession } from 'next-auth/react';
import { AlertCircle, ExternalLink, GripVertical, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  Badge,
  Button,
  EmptyState,
  Modal,
  PageHead,
  SearchBar,
  useToast,
} from '@/components/ui';
import type { ModalField } from '@/components/ui';
import styles from './page.module.css';

type Status = 'BACKLOG' | 'A_FAZER' | 'EM_ANDAMENTO' | 'REVISAO' | 'CONCLUIDO';
type Tipo = 'BUG' | 'MELHORIA' | 'SUGESTAO' | 'TAREFA';
type Prioridade = 'BAIXA' | 'MEDIA' | 'ALTA' | 'URGENTE';

interface Pessoa {
  id: string;
  name: string | null;
  email: string | null;
}

interface Tarefa {
  id: string;
  titulo: string;
  descricao: string | null;
  tipo: Tipo;
  status: Status;
  prioridade: Prioridade;
  origem: string;
  rota: string | null;
  contexto: Record<string, unknown> | null;
  resolucao: string | null;
  notificar: boolean;
  criadoPorId: string | null;
  atribuidoAId: string | null;
  concluidaEm: string | null;
  createdAt: string;
  updatedAt: string;
  criadoPor: Pessoa | null;
  atribuidoA: Pessoa | null;
}

const COLUNAS: { status: Status; titulo: string; cor: string }[] = [
  { status: 'BACKLOG', titulo: 'Backlog', cor: 'var(--text-muted)' },
  { status: 'A_FAZER', titulo: 'A fazer', cor: 'var(--color-info)' },
  { status: 'EM_ANDAMENTO', titulo: 'Em andamento', cor: 'var(--color-warning)' },
  { status: 'REVISAO', titulo: 'Revisão', cor: 'var(--color-primary)' },
  { status: 'CONCLUIDO', titulo: 'Concluído', cor: 'var(--color-success)' },
];

const TIPO_LABEL: Record<Tipo, string> = {
  BUG: 'Bug',
  MELHORIA: 'Melhoria',
  SUGESTAO: 'Sugestão',
  TAREFA: 'Tarefa',
};

const TIPO_BADGE: Record<Tipo, 'red' | 'blue' | 'violet' | 'gold'> = {
  BUG: 'red',
  MELHORIA: 'blue',
  SUGESTAO: 'violet',
  TAREFA: 'gold',
};

const PRIORIDADE_BADGE: Record<Prioridade, 'gray' | 'blue' | 'warn' | 'red'> = {
  BAIXA: 'gray',
  MEDIA: 'blue',
  ALTA: 'warn',
  URGENTE: 'red',
};

const PRIORIDADE_LABEL: Record<Prioridade, string> = {
  BAIXA: 'Baixa',
  MEDIA: 'Média',
  ALTA: 'Alta',
  URGENTE: 'Urgente',
};

interface FormState {
  titulo: string;
  descricao: string;
  tipo: Tipo;
  status: Status;
  prioridade: Prioridade;
  atribuidoAId: string;
  notificar: boolean;
  resolucao: string;
}

const FORM_VAZIO: FormState = {
  titulo: '',
  descricao: '',
  tipo: 'BUG',
  status: 'BACKLOG',
  prioridade: 'MEDIA',
  atribuidoAId: '',
  notificar: true,
  resolucao: '',
};

function dataCurta(iso: string) {
  try {
    return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  } catch {
    return '';
  }
}

export default function TarefasPage() {
  const { data: session, status: sessionStatus } = useSession();
  const { toast, confirm } = useToast();
  const isMaster = session?.user?.role === 'SUPER_ADMIN';

  const [tarefas, setTarefas] = useState<Tarefa[]>([]);
  const [usuarios, setUsuarios] = useState<Pessoa[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState('');
  const [busca, setBusca] = useState('');
  const [filtroTipo, setFiltroTipo] = useState('');
  const [filtroPrioridade, setFiltroPrioridade] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editando, setEditando] = useState<Tarefa | null>(null);
  const [form, setForm] = useState<FormState>(FORM_VAZIO);
  const [salvando, setSalvando] = useState(false);
  const [arrastando, setArrastando] = useState<string | null>(null);
  const [colunaAlvo, setColunaAlvo] = useState<Status | null>(null);

  const carregar = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/tarefas', { cache: 'no-store' });
      if (res.status === 403) {
        setErro('Acesso restrito ao SUPER_ADMIN.');
        setTarefas([]);
        return;
      }
      if (!res.ok) throw new Error('falha');
      const data = await res.json();
      setTarefas(Array.isArray(data) ? data : []);
      setErro('');
    } catch {
      setErro('Não foi possível carregar as tarefas.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Busca inicial ao confirmar a sessão de administrador.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (sessionStatus === 'authenticated' && isMaster) carregar();
  }, [sessionStatus, isMaster, carregar]);

  useEffect(() => {
    if (sessionStatus !== 'authenticated' || !isMaster) return;
    fetch('/api/usuarios')
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => {
        const lista = Array.isArray(d) ? d : d?.usuarios || [];
        setUsuarios(
          lista
            .filter((u: Pessoa) => !!u.id)
            .map((u: Pessoa) => ({ id: u.id, name: u.name, email: u.email })),
        );
      })
      .catch(() => {});
  }, [sessionStatus, isMaster]);

  const filtradas = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return tarefas.filter((t) => {
      if (filtroTipo && t.tipo !== filtroTipo) return false;
      if (filtroPrioridade && t.prioridade !== filtroPrioridade) return false;
      if (!termo) return true;
      return (
        t.titulo.toLowerCase().includes(termo) ||
        (t.descricao || '').toLowerCase().includes(termo) ||
        (t.rota || '').toLowerCase().includes(termo) ||
        (t.criadoPor?.name || '').toLowerCase().includes(termo)
      );
    });
  }, [tarefas, busca, filtroTipo, filtroPrioridade]);

  const porStatus = useMemo(() => {
    const mapa: Record<Status, Tarefa[]> = {
      BACKLOG: [],
      A_FAZER: [],
      EM_ANDAMENTO: [],
      REVISAO: [],
      CONCLUIDO: [],
    };
    for (const t of filtradas) {
      if (mapa[t.status]) mapa[t.status].push(t);
    }
    return mapa;
  }, [filtradas]);

  const abrirNova = () => {
    setEditando(null);
    setForm(FORM_VAZIO);
    setModalOpen(true);
  };

  const abrirEdicao = (t: Tarefa) => {
    setEditando(t);
    setForm({
      titulo: t.titulo,
      descricao: t.descricao || '',
      tipo: t.tipo,
      status: t.status,
      prioridade: t.prioridade,
      atribuidoAId: t.atribuidoAId || '',
      notificar: t.notificar,
      resolucao: t.resolucao || '',
    });
    setModalOpen(true);
  };

  const alterarCampo = (name: string, value: string | number | boolean) => {
    setForm((prev) => ({ ...prev, [name]: value } as FormState));
  };

  const salvar = async () => {
    if (form.titulo.trim().length < 3) {
      toast('Informe um título com pelo menos 3 caracteres.', 'err');
      return;
    }
    setSalvando(true);
    try {
      const payload = {
        titulo: form.titulo.trim(),
        descricao: form.descricao.trim(),
        tipo: form.tipo,
        status: form.status,
        prioridade: form.prioridade,
        atribuidoAId: form.atribuidoAId || null,
        notificar: form.notificar,
        resolucao: form.resolucao.trim(),
      };
      const res = await fetch(editando ? `/api/tarefas/${editando.id}` : '/api/tarefas', {
        method: editando ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editando ? payload : { ...payload, atribuidoAId: form.atribuidoAId || '', origem: 'USUARIO' }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || 'Erro ao salvar');
      }
      toast(editando ? 'Tarefa atualizada.' : 'Tarefa criada.');
      setModalOpen(false);
      await carregar();
    } catch (e) {
      toast((e as Error).message || 'Erro ao salvar tarefa.', 'err');
    } finally {
      setSalvando(false);
    }
  };

  const mudarStatus = async (id: string, status: Status) => {
    const atual = tarefas.find((t) => t.id === id);
    if (!atual || atual.status === status) return;
    setTarefas((prev) => prev.map((t) => (t.id === id ? { ...t, status, concluidaEm: status === 'CONCLUIDO' ? new Date().toISOString() : null } : t)));
    try {
      const res = await fetch(`/api/tarefas/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) throw new Error();
      if (status === 'CONCLUIDO') toast('Tarefa concluída.');
    } catch {
      toast('Não foi possível mover a tarefa.', 'err');
      await carregar();
    }
  };

  const excluir = (t: Tarefa) => {
    confirm(
      `Excluir a tarefa "${t.titulo}"? Esta ação não pode ser desfeita.`,
      async () => {
        try {
          const res = await fetch(`/api/tarefas/${t.id}`, { method: 'DELETE' });
          if (!res.ok) throw new Error();
          toast('Tarefa excluída.');
          await carregar();
        } catch {
          toast('Erro ao excluir tarefa.', 'err');
        }
      },
      { title: 'Excluir tarefa', danger: true },
    );
  };

  const fields: ModalField[] = [
    { name: 'titulo', label: 'Título', type: 'text', required: true, full: true, placeholder: 'Resumo curto do problema ou ideia' },
    { name: 'tipo', label: 'Tipo', type: 'select', options: Object.entries(TIPO_LABEL).map(([value, label]) => ({ value, label })) },
    { name: 'prioridade', label: 'Prioridade', type: 'select', options: Object.entries(PRIORIDADE_LABEL).map(([value, label]) => ({ value, label })) },
    { name: 'status', label: 'Status', type: 'select', options: COLUNAS.map((c) => ({ value: c.status, label: c.titulo })) },
    {
      name: 'atribuidoAId',
      label: 'Responsável',
      type: 'select',
      options: [{ value: '', label: 'Sem responsável' }, ...usuarios.map((u) => ({ value: u.id, label: u.name || u.email || u.id }))],
    },
    { name: 'descricao', label: 'Descrição', type: 'textarea', full: true, rows: 4, placeholder: 'O que aconteceu, onde e o que era esperado...' },
    { name: 'notificar', label: 'Notificação', type: 'checkbox', full: true, placeholder: 'Destacar no aviso de tarefas abertas' },
  ];

  if (editando) {
    fields.push({ name: 'resolucao', label: 'Resolução / observações', type: 'textarea', full: true, rows: 3, placeholder: 'Como foi resolvido ou o que foi decidido' });
  }

  if (sessionStatus === 'loading') {
    return (
      <div className={styles.page}>
        <PageHead title="Tarefas Internas" subtitle="Carregando..." />
      </div>
    );
  }

  if (!isMaster) {
    return (
      <div className={styles.page}>
        <PageHead title="Tarefas Internas" subtitle="Bugs, melhorias e sugestões" />
        <EmptyState icon={<AlertCircle size={28} />} title="Acesso restrito" message="Esta área é exclusiva do SUPER_ADMIN." />
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <PageHead
        title="Tarefas Internas"
        subtitle="Bugs, melhorias e sugestões enviadas pela equipe e pelo Levi"
        actions={<Button icon={<Plus size={16} />} onClick={abrirNova}>Nova tarefa</Button>}
      />

      <div className={styles.filters}>
        <SearchBar value={busca} onChange={setBusca} placeholder="Buscar por título, descrição, rota ou autor..." />
        <select className={styles.filterSelect} value={filtroTipo} onChange={(e) => setFiltroTipo(e.target.value)} aria-label="Filtrar por tipo">
          <option value="">Todos os tipos</option>
          {Object.entries(TIPO_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <select className={styles.filterSelect} value={filtroPrioridade} onChange={(e) => setFiltroPrioridade(e.target.value)} aria-label="Filtrar por prioridade">
          <option value="">Todas as prioridades</option>
          {Object.entries(PRIORIDADE_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </div>

      {erro && <div className={styles.erro}>{erro}</div>}

      {loading ? (
        <div className={styles.loading}>Carregando tarefas...</div>
      ) : (
        <div className={styles.board}>
          {COLUNAS.map((coluna) => {
            const itens = porStatus[coluna.status];
            return (
              <div
                key={coluna.status}
                className={`${styles.column} ${colunaAlvo === coluna.status ? styles.columnDrop : ''}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setColunaAlvo(coluna.status);
                }}
                onDragLeave={(e) => {
                  if (e.currentTarget === e.target) setColunaAlvo(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const id = e.dataTransfer.getData('text/plain') || arrastando;
                  setColunaAlvo(null);
                  setArrastando(null);
                  if (id) mudarStatus(id, coluna.status);
                }}
              >
                <div className={styles.columnHead}>
                  <span className={styles.columnDot} style={{ background: coluna.cor }} />
                  <span className={styles.columnTitle}>{coluna.titulo}</span>
                  <span className={styles.columnCount}>{itens.length}</span>
                </div>

                <div className={styles.cards}>
                  {itens.length === 0 && <p className={styles.emptyCol}>Nenhuma tarefa</p>}
                  {itens.map((t) => (
                    <article
                      key={t.id}
                      className={`${styles.card} ${arrastando === t.id ? styles.cardDragging : ''}`}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData('text/plain', t.id);
                        e.dataTransfer.effectAllowed = 'move';
                        setArrastando(t.id);
                      }}
                      onDragEnd={() => {
                        setArrastando(null);
                        setColunaAlvo(null);
                      }}
                    >
                      <div className={styles.cardTop}>
                        <span className={styles.grip} title="Arraste para mover"><GripVertical size={14} /></span>
                        <Badge variant={TIPO_BADGE[t.tipo]}>{TIPO_LABEL[t.tipo]}</Badge>
                        <Badge variant={PRIORIDADE_BADGE[t.prioridade]}>{PRIORIDADE_LABEL[t.prioridade]}</Badge>
                        {t.origem === 'LEVI' && <Badge variant="gold">Levi</Badge>}
                        <span className={styles.cardDate}>{dataCurta(t.createdAt)}</span>
                      </div>

                      <h3 className={styles.cardTitle}>{t.titulo}</h3>
                      {t.descricao && <p className={styles.cardDesc}>{t.descricao}</p>}

                      {t.rota && (
                        <div className={styles.cardMeta}>
                          <ExternalLink size={12} />
                          <span>{t.rota}</span>
                        </div>
                      )}
                      <div className={styles.cardMeta}>
                        <span>Criado por {t.criadoPor?.name || 'Sistema'}</span>
                        {t.atribuidoA && <span>· {t.atribuidoA.name}</span>}
                      </div>

                      <div className={styles.cardActions}>
                        <select
                          className={styles.statusSelect}
                          value={t.status}
                          onChange={(e) => mudarStatus(t.id, e.target.value as Status)}
                          aria-label={`Alterar status de ${t.titulo}`}
                        >
                          {COLUNAS.map((c) => <option key={c.status} value={c.status}>{c.titulo}</option>)}
                        </select>
                        <button type="button" className={styles.iconBtn} onClick={() => abrirEdicao(t)} title="Editar tarefa" aria-label="Editar tarefa">
                          <Pencil size={14} />
                        </button>
                        <button type="button" className={`${styles.iconBtn} ${styles.iconDanger}`} onClick={() => excluir(t)} title="Excluir tarefa" aria-label="Excluir tarefa">
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        title={editando ? 'Editar tarefa' : 'Nova tarefa'}
        description={editando ? `Criada em ${new Date(editando.createdAt).toLocaleString('pt-BR')}` : 'Registre um bug, melhoria ou sugestão.'}
        fields={fields}
        values={{
          titulo: form.titulo,
          tipo: form.tipo,
          prioridade: form.prioridade,
          status: form.status,
          atribuidoAId: form.atribuidoAId,
          descricao: form.descricao,
          notificar: form.notificar,
          resolucao: form.resolucao,
        }}
        onChange={alterarCampo}
        onClose={() => setModalOpen(false)}
        onSave={salvar}
        saveLabel={salvando ? 'Salvando...' : 'Salvar'}
        saveDisabled={salvando}
        size="lg"
      >
        {editando?.contexto && Object.keys(editando.contexto).length > 0 && (
          <div className={styles.contextBox}>
            <strong>Contexto capturado</strong>
            <pre>{JSON.stringify(editando.contexto, null, 2)}</pre>
          </div>
        )}
      </Modal>
    </div>
  );
}
