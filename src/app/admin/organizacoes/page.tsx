'use client';

import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Pencil, Trash2, Building2, Eye, ExternalLink } from 'lucide-react';
import PageHead from '@/components/ui/PageHead';
import Button from '@/components/ui/Button';
import Badge from '@/components/ui/Badge';
import Modal, { ModalField } from '@/components/ui/Modal';
import EmptyState from '@/components/ui/EmptyState';
import SearchBar from '@/components/ui/SearchBar';
import { useToast } from '@/components/ui/Toast';
import styles from '@/components/ui/form.module.css';

interface Organizacao {
  id: string;
  nome: string;
  slug: string;
  descricao: string | null;
  ativo: boolean;
  sitePublico: boolean;
  sede?: boolean;
  dominioPersonalizado: string | null;
  createdAt: string;
  _count?: {
    usuarios: number;
    membros: number;
    liderancas: number;
    eventos: number;
    congregacoes: number;
  };
  configuracoes?: { nomeIgreja: string } | null;
}

export default function OrganizacoesPage() {
  const { toast, confirm } = useToast();
  const router = useRouter();
  const [organizacoes, setOrganizacoes] = useState<Organizacao[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filtroStatus, setFiltroStatus] = useState<'todas' | 'ativas' | 'inativas'>('todas');
  const [modalOpen, setModalOpen] = useState(false);
  const [editando, setEditando] = useState<Organizacao | null>(null);
  const [form, setForm] = useState({
    nome: '',
    descricao: '',
    slug: '',
    dominioPersonalizado: '',
    ativo: true,
    sitePublico: true,
    sede: false,
  });

  const fetchOrganizacoes = useCallback(() => {
    fetch('/api/organizacoes?incluirInativas=true')
      .then((r) => r.json())
      .then((d) => {
        const list = Array.isArray(d) ? d : d?.organizacoes || [];
        setOrganizacoes(list);
      })
      .catch(() => setOrganizacoes([]))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { fetchOrganizacoes(); }, [fetchOrganizacoes]);

  const openNovo = () => {
    setEditando(null);
    setForm({ nome: '', descricao: '', slug: '', dominioPersonalizado: '', ativo: true, sitePublico: true, sede: false });
    setModalOpen(true);
  };

  const openEditar = (org: Organizacao) => {
    setEditando(org);
    setForm({
      nome: org.nome,
      descricao: org.descricao || '',
      slug: org.slug,
      dominioPersonalizado: org.dominioPersonalizado || '',
      ativo: org.ativo,
      sitePublico: org.sitePublico ?? true,
      sede: org.sede ?? false,
    });
    setModalOpen(true);
  };

  const openDetalhes = (org: Organizacao) => {
    router.push(`/admin/organizacoes/${org.id}`);
  };

  const salvar = async () => {
    if (!form.nome.trim()) {
      toast('Nome é obrigatório.', 'warn');
      return;
    }
    if (!form.slug.trim()) {
      toast('Slug é obrigatório.', 'warn');
      return;
    }
    if (!/^[a-z0-9-]+$/.test(form.slug)) {
      toast('Slug deve conter apenas letras minúsculas, números e hífens.', 'warn');
      return;
    }

    const payload = {
      nome: form.nome,
      descricao: form.descricao || undefined,
      slug: form.slug,
      dominioPersonalizado: form.dominioPersonalizado || undefined,
      ativo: form.ativo,
      sitePublico: form.sitePublico,
      // só é enviado quando muda (a API restringe a alteração ao SUPER_ADMIN)
      ...((editando ? (editando.sede ?? false) : false) !== form.sede ? { sede: form.sede } : {}),
    };

    const url = editando ? `/api/organizacoes/${editando.id}` : '/api/organizacoes';
    const method = editando ? 'PUT' : 'POST';

    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (res.ok) {
      toast(editando ? 'Organização atualizada.' : 'Organização criada.', 'ok');
      setModalOpen(false);
      fetchOrganizacoes();
    } else {
      const d = await res.json().catch(() => ({}));
      toast(d.error || 'Erro ao salvar organização.', 'err');
    }
  };

  const toggleSitePublico = async (org: Organizacao) => {
    const novo = !org.sitePublico;
    const res = await fetch(`/api/organizacoes/${org.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sitePublico: novo }),
    });
    if (res.ok) {
      toast(novo ? `Site público de "${org.nome}" habilitado.` : `Site público de "${org.nome}" desligado.`, 'ok');
      fetchOrganizacoes();
    } else {
      toast('Erro ao alterar site público.', 'err');
    }
  };

  const excluir = (org: Organizacao) => {
    confirm(`Excluir a organização "${org.nome}"? Esta ação não pode ser desfeita.`, async () => {
      const res = await fetch(`/api/organizacoes/${org.id}`, { method: 'DELETE' });
      if (res.ok) {
        toast('Organização excluída.', 'ok');
        fetchOrganizacoes();
      } else {
        toast('Erro ao excluir organização.', 'err');
      }
    }, { title: 'Excluir organização', danger: true });
  };

  const campos: ModalField[] = [
    { name: 'nome', label: 'Nome', value: form.nome, required: true },
    { name: 'slug', label: 'Slug (URL)', value: form.slug, required: true, placeholder: 'ex: minha-igreja' },
    { name: 'descricao', label: 'Descrição', type: 'textarea', value: form.descricao },
    { name: 'dominioPersonalizado', label: 'Domínio personalizado (opcional)', value: form.dominioPersonalizado, placeholder: 'ex: igreja.exemplo.com' },
    { name: 'ativo', label: 'Ativa', type: 'checkbox', value: form.ativo, placeholder: 'Organização ativa e acessível' },
    { name: 'sitePublico', label: 'Site público', type: 'checkbox', value: form.sitePublico, placeholder: 'Exibir esta congregação no portal (/igreja/{slug})' },
    { name: 'sede', label: 'Sede', type: 'checkbox', value: form.sede, placeholder: 'Esta organização é a sede (recebe os repasses)' },
  ];

  const onChange = (name: string, value: string | number | boolean) => {
    setForm((p) => ({ ...p, [name]: value }));
  };

  const orgInicialId = organizacoes
    .filter((o) => o.ativo)
    .reduce<Organizacao | null>((inicial, org) => {
      if (!inicial) return org;
      return new Date(org.createdAt).getTime() < new Date(inicial.createdAt).getTime() ? org : inicial;
    }, null)?.id;

  const totalAtivas = organizacoes.filter((o) => o.ativo).length;
  const totalInativas = organizacoes.length - totalAtivas;

  const filtrados = organizacoes.filter((o) => {
    if (filtroStatus === 'ativas' && !o.ativo) return false;
    if (filtroStatus === 'inativas' && o.ativo) return false;
    if (!search) return true;
    const termo = search.toLowerCase();
    return o.nome.toLowerCase().includes(termo) || o.slug.toLowerCase().includes(termo);
  });

  return (
    <div>
      <PageHead
        title="Congregações"
        subtitle="Organizações com site próprio · desativar apenas oculta a congregação, sem apagar os dados"
        actions={<Button icon={<Plus size={16} />} onClick={openNovo} size="sm">Nova Congregação</Button>}
      />

      <div className={styles.toolbar} style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
        <SearchBar value={search} onChange={setSearch} placeholder="Buscar congregação..." />
        <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
          <Button
            size="sm"
            variant={filtroStatus === 'todas' ? 'primary' : 'secondary'}
            onClick={() => setFiltroStatus('todas')}
          >
            Todas ({organizacoes.length})
          </Button>
          <Button
            size="sm"
            variant={filtroStatus === 'ativas' ? 'primary' : 'secondary'}
            onClick={() => setFiltroStatus('ativas')}
          >
            Ativas ({totalAtivas})
          </Button>
          <Button
            size="sm"
            variant={filtroStatus === 'inativas' ? 'primary' : 'secondary'}
            onClick={() => setFiltroStatus('inativas')}
          >
            Inativas ({totalInativas})
          </Button>
        </div>
      </div>

      {loading ? (
        <div className={styles.loadingState}>Carregando congregações...</div>
      ) : filtrados.length === 0 ? (
        <EmptyState
          icon={<Building2 size={30} />}
          title="Nenhuma congregação encontrada"
          message={search ? 'Tente outro termo de busca.' : 'Cadastre a primeira congregação do sistema.'}
          action={<Button icon={<Plus size={16} />} onClick={openNovo} size="sm">Nova Congregação</Button>}
        />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {filtrados.map((org) => (
            <div key={org.id} className={styles.listItem}>
              <div className={styles.listItemAvatar}>
                <div style={{ width: 44, height: 44, borderRadius: '50%', background: 'var(--gradient-gold-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Building2 size={20} style={{ color: 'var(--color-primary)' }} />
                </div>
                <div className={styles.listItemInfo}>
                  <h4>{org.nome}</h4>
                  <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                    Slug: <code style={{ background: 'var(--bg-input)', padding: '0 0.3rem', borderRadius: '2px' }}>{org.slug}</code>
                    {org.dominioPersonalizado && ` · Domínio: ${org.dominioPersonalizado}`}
                  </p>
                  <p style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                    Membros: {org._count?.membros ?? 0} · Líderes: {org._count?.liderancas ?? 0} · Eventos: {org._count?.eventos ?? 0} · Congregações: {org._count?.congregacoes ?? 0}
                  </p>
                </div>
              </div>
              <div className={styles.listItemActions}>
                {org.sede && <Badge variant="gold">Sede</Badge>}
                {org.id === orgInicialId && (
                  <Badge variant="gold">INICIAL · PORTAL GERAL</Badge>
                )}
                <Badge variant={org.ativo ? 'ok' : 'err'}>{org.ativo ? 'ATIVA' : 'INATIVA'}</Badge>
                <Badge variant={org.sitePublico ? 'info' : 'mut'}>
                  {org.sitePublico ? 'SITE ON' : 'SITE OFF'}
                </Badge>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => toggleSitePublico(org)}
                  title={org.sitePublico ? 'Desligar site público' : 'Ligar site público'}
                >
                  {org.sitePublico ? 'Desligar site' : 'Ligar site'}
                </Button>
                {org.sitePublico && org.ativo && org.slug && (
                  <a
                    href={`/igreja/${org.slug}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-outline btn-sm"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                  >
                    <ExternalLink size={13} /> Ver site
                  </a>
                )}
                <Button size="sm" variant="secondary" icon={<Eye size={14} />} onClick={() => openDetalhes(org)}>Detalhes</Button>
                <Button size="sm" variant="secondary" icon={<Pencil size={14} />} onClick={() => openEditar(org)}>Editar</Button>
                <Button size="sm" variant="danger" icon={<Trash2 size={14} />} onClick={() => excluir(org)}>Excluir</Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        title={editando ? 'Editar Congregação' : 'Nova Congregação'}
        description="POST/PUT /api/organizacoes · publicação via sitePublico"
        fields={campos}
        values={form as unknown as Record<string, string | number | boolean>}
        onChange={onChange}
        onClose={() => setModalOpen(false)}
        onSave={salvar}
        saveLabel={editando ? 'Salvar alterações' : 'Criar congregação'}
      />
    </div>
  );
}