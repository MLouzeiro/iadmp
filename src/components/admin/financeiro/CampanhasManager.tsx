'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, Target } from 'lucide-react';
import Button from '@/components/ui/Button';
import Badge from '@/components/ui/Badge';
import Modal, { ModalField } from '@/components/ui/Modal';
import EmptyState from '@/components/ui/EmptyState';
import Progress from '@/components/ui/Progress';
import { useToast } from '@/components/ui/Toast';
import { formatarDataBR, paraInputDate, parseDataDateOnly, separarDataHora } from '@/lib/datas';
import styles from './campanhas.module.css';

export interface EventoComCampanhas {
  id: string;
  nome: string;
  organizacaoId: string;
  congregacaoId?: string | null;
  campanhas?: { id: string; nome: string; principal: boolean }[];
}

interface Campanha {
  id: string;
  eventoId: string;
  organizacaoId: string;
  nome: string;
  principal: boolean;
  meta: string | number;
  valorArrecadado: string | number;
  dataInicio: string;
  dataFim: string;
  descricao: string | null;
  evento?: { id: string; nome: string } | null;
  _count?: { lancamentos: number };
}

interface Props {
  eventos: EventoComCampanhas[];
  loadingEventos?: boolean;
  onChanged?: () => void;
}

function money(v: string | number) {
  const n = typeof v === 'string' ? parseFloat(v) : v;
  return (n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function hoje() {
  return separarDataHora(new Date()).data;
}

function daquiA30Dias() {
  const d = parseDataDateOnly(hoje());
  d.setUTCDate(d.getUTCDate() + 30);
  return paraInputDate(d);
}

export default function CampanhasManager({ eventos, loadingEventos, onChanged }: Props) {
  const { toast, confirm } = useToast();
  const [campanhas, setCampanhas] = useState<Campanha[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editando, setEditando] = useState<Campanha | null>(null);
  const [form, setForm] = useState({
    eventoId: '',
    nome: '',
    meta: '',
    dataInicio: hoje(),
    dataFim: daquiA30Dias(),
    descricao: '',
    principal: true,
  });

  const carregar = useCallback(() => {
    setLoading(true);
    setErro('');
    fetch('/api/financeiro/campanhas')
      .then(async (r) => {
        const d = await r.json().catch(() => null);
        if (!r.ok) throw new Error(d?.error || 'Erro ao carregar campanhas');
        return d;
      })
      .then((d) => setCampanhas(Array.isArray(d) ? d : []))
      .catch((e: unknown) => {
        setCampanhas([]);
        setErro(e instanceof Error ? e.message : 'Erro ao carregar campanhas');
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    let ativo = true;
    fetch('/api/financeiro/campanhas')
      .then(async (r) => {
        const d = await r.json().catch(() => null);
        if (!r.ok) throw new Error(d?.error || 'Erro ao carregar campanhas');
        return d;
      })
      .then((d) => { if (ativo) setCampanhas(Array.isArray(d) ? d : []); })
      .catch((e: unknown) => {
        if (!ativo) return;
        setCampanhas([]);
        setErro(e instanceof Error ? e.message : 'Erro ao carregar campanhas');
      })
      .finally(() => { if (ativo) setLoading(false); });
    return () => { ativo = false; };
  }, []);

  const eventoSelecionado = useMemo(
    () => eventos.find((e) => e.id === form.eventoId) || null,
    [eventos, form.eventoId]
  );

  const openNova = () => {
    const evento = eventos.length === 1 ? eventos[0] : null;
    setEditando(null);
    setForm({
      eventoId: evento?.id || '',
      nome: '',
      meta: '',
      dataInicio: hoje(),
      dataFim: daquiA30Dias(),
      descricao: '',
      principal: !evento || (evento.campanhas?.length || 0) === 0,
    });
    setModalOpen(true);
  };

  const openEditar = (campanha: Campanha) => {
    setEditando(campanha);
    setForm({
      eventoId: campanha.eventoId,
      nome: campanha.nome,
      meta: String(campanha.meta),
      dataInicio: campanha.dataInicio.slice(0, 10),
      dataFim: campanha.dataFim.slice(0, 10),
      descricao: campanha.descricao || '',
      principal: campanha.principal,
    });
    setModalOpen(true);
  };

  const onChange = (name: string, value: string | number | boolean) => {
    setForm((prev) => {
      if (name === 'eventoId') {
        const evento = eventos.find((e) => e.id === String(value));
        return {
          ...prev,
          eventoId: String(value),
          principal: (evento?.campanhas?.length || 0) === 0,
        };
      }
      return { ...prev, [name]: value };
    });
  };

  const salvar = async () => {
    if (!editando && !form.eventoId) {
      toast('Selecione o evento da campanha.', 'warn');
      return;
    }
    if (!form.nome.trim()) {
      toast('Informe o nome da campanha.', 'warn');
      return;
    }
    if (!form.meta || Number(form.meta) <= 0) {
      toast('Informe uma meta maior que zero.', 'warn');
      return;
    }

    const evento = eventos.find((e) => e.id === form.eventoId);
    const payload = editando
      ? {
          nome: form.nome,
          meta: Number(form.meta),
          dataInicio: form.dataInicio,
          dataFim: form.dataFim,
          descricao: form.descricao || undefined,
          principal: form.principal,
        }
      : {
          organizacaoId: evento?.organizacaoId,
          eventoId: form.eventoId,
          nome: form.nome,
          meta: Number(form.meta),
          dataInicio: form.dataInicio,
          dataFim: form.dataFim,
          descricao: form.descricao || undefined,
          principal: form.principal,
        };

    const res = await fetch(
      editando ? `/api/financeiro/campanhas/${editando.id}` : '/api/financeiro/campanhas',
      {
        method: editando ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    );

    if (res.ok) {
      toast(editando ? 'Campanha atualizada.' : 'Campanha criada.', 'ok');
      setModalOpen(false);
      carregar();
      onChanged?.();
    } else {
      const d = await res.json().catch(() => ({}));
      toast(d.error || 'Erro ao salvar campanha.', 'err');
    }
  };

  const excluir = (campanha: Campanha) => {
    confirm(`Excluir a campanha "${campanha.nome}"?`, async () => {
      const res = await fetch(`/api/financeiro/campanhas/${campanha.id}`, { method: 'DELETE' });
      if (res.ok) {
        toast('Campanha excluída. Os lançamentos continuam no evento.', 'ok');
        carregar();
        onChanged?.();
      } else {
        const d = await res.json().catch(() => ({}));
        toast(d.error || 'Erro ao excluir campanha.', 'err');
      }
    }, { title: 'Excluir campanha', danger: true });
  };

  const campos: ModalField[] = [
    ...(!editando ? [{
      name: 'eventoId',
      label: 'Evento',
      type: 'select' as const,
      value: form.eventoId,
      required: true,
      options: [
        { value: '', label: loadingEventos ? 'Carregando eventos...' : 'Selecione o evento...' },
        ...eventos.map((e) => ({ value: e.id, label: e.nome })),
      ],
      full: true,
    }] : []),
    { name: 'nome', label: 'Nome da campanha', value: form.nome, required: true, full: true },
    { name: 'meta', label: 'Meta (R$)', type: 'number', value: form.meta, required: true, min: 0, step: 0.01 },
    {
      name: 'principal',
      label: 'Modo de rateio',
      type: 'checkbox',
      value: form.principal,
      placeholder: 'Campanha principal (recebe lançamentos sem campanha)',
      full: true,
    },
    { name: 'dataInicio', label: 'Início', type: 'date', value: form.dataInicio, required: true },
    { name: 'dataFim', label: 'Fim', type: 'date', value: form.dataFim, required: true },
    { name: 'descricao', label: 'Descrição', type: 'textarea', value: form.descricao, full: true },
  ];

  return (
    <div>
      <div className={styles.hint}>
        <strong>Campanha única ou múltiplas campanhas:</strong> a primeira campanha do evento entra no modo
        único e recebe todos os lançamentos sem campanha. Ao adicionar mais de uma, marque a campanha
        principal para receber os lançamentos não vinculados; os demais valores são rateados pelo vínculo
        escolhido em cada lançamento.
        {eventoSelecionado && !editando && (
          <> Evento selecionado: <strong>{eventoSelecionado.nome}</strong> ({eventoSelecionado.campanhas?.length || 0} campanha(s)).</>
        )}
      </div>

      <div className={styles.toolbar}>
        <span style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>
          {campanhas.length} campanha(s) no escopo atual
        </span>
        <Button icon={<Plus size={16} />} onClick={openNova} size="sm">Nova campanha</Button>
      </div>

      {loading ? (
        <div className={styles.state}>Carregando campanhas...</div>
      ) : erro ? (
        <div className={`${styles.state} ${styles.error}`}>{erro}</div>
      ) : campanhas.length === 0 ? (
        <EmptyState
          icon={<Target size={30} />}
          title="Nenhuma campanha cadastrada"
          message="Crie a primeira campanha de arrecadação para um evento."
          action={<Button icon={<Plus size={16} />} onClick={openNova} size="sm">Nova campanha</Button>}
        />
      ) : (
        <div className={styles.grid}>
          {campanhas.map((campanha) => {
            const arrecadado = Number(campanha.valorArrecadado) || 0;
            const meta = Number(campanha.meta) || 0;
            return (
              <article key={campanha.id} className={styles.card}>
                <div className={styles.cardHead}>
                  <div>
                    <h3 className={styles.title}>{campanha.nome}</h3>
                    <p className={styles.eventName}>
                      {campanha.evento?.nome || 'Evento'}
                      {campanha._count ? ` · ${campanha._count.lancamentos} lançamento(s) vinculado(s)` : ''}
                    </p>
                  </div>
                  {campanha.principal && <Badge variant="gold">Principal</Badge>}
                </div>

                <Progress
                  value={arrecadado}
                  max={meta || 1}
                  showValue
                  tone={arrecadado >= meta ? 'success' : 'gold'}
                />

                <div className={styles.numbers}>
                  <span>Arrecadado <strong>{money(arrecadado)}</strong></span>
                  <span>Meta <strong>{money(meta)}</strong></span>
                </div>

                <div className={styles.dates}>
                  <span>{formatarDataBR(campanha.dataInicio)}</span>
                  <span>até {formatarDataBR(campanha.dataFim)}</span>
                </div>

                {campanha.descricao && <p className={styles.desc}>{campanha.descricao}</p>}

                <div className={styles.actions}>
                  <Button size="sm" variant="secondary" icon={<Pencil size={14} />} onClick={() => openEditar(campanha)}>
                    Editar
                  </Button>
                  <Button size="sm" variant="danger" icon={<Trash2 size={14} />} onClick={() => excluir(campanha)}>
                    Excluir
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        title={editando ? 'Editar campanha' : 'Nova campanha'}
        description={
          editando
            ? 'A campanha continua vinculada ao mesmo evento.'
            : 'Adicione uma campanha única ou mais campanhas ao mesmo evento.'
        }
        fields={campos}
        values={form as unknown as Record<string, string | number | boolean>}
        onChange={onChange}
        onClose={() => setModalOpen(false)}
        onSave={salvar}
        saveLabel={editando ? 'Salvar alterações' : 'Criar campanha'}
      />
    </div>
  );
}
