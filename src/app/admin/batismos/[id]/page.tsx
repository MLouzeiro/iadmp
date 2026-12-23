'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, Plus, Printer, CheckCircle2, Trash2 } from 'lucide-react';
import Button from '@/components/ui/Button';
import styles from '@/app/admin/batismos/batismos.module.css';

interface Candidato { id: string; nome: string | null; telefone: string | null; status: string; membro?: { nome: string } | null }
interface Cerimonia { id: string; data: string; hora: string; local: string; ministrante: string; status: string; observacoes: string | null; candidatos: Candidato[] }
interface Membro { id: string; nome: string }

const estados = ['INSCRITO', 'EM_PREPARACAO', 'APROVADO', 'BATIZADO', 'DESISTIU'];

export default function BatismoDetailPage() {
  const params = useParams<{ id: string }>();
  const [cerimonia, setCerimonia] = useState<Cerimonia | null>(null);
  const [membros, setMembros] = useState<Membro[]>([]);
  const [membroId, setMembroId] = useState('');
  const [nome, setNome] = useState('');
  const [telefone, setTelefone] = useState('');
  const [adicionar, setAdicionar] = useState(false);

  const carregar = useCallback(async () => {
    const response = await fetch(`/api/batismos/${params.id}`);
    if (response.ok) setCerimonia(await response.json());
  }, [params.id]);
  useEffect(() => { carregar(); fetch('/api/membros?limit=1000').then((r) => r.ok ? r.json() : null).then((r) => setMembros(r?.membros || [])); }, [carregar]);

  const adicionarCandidato = async (event: React.FormEvent) => {
    event.preventDefault();
    const response = await fetch(`/api/batismos/${params.id}/candidatos`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(membroId ? { membroId } : { nome, telefone }) });
    if (response.ok) { setAdicionar(false); setNome(''); setTelefone(''); setMembroId(''); carregar(); }
  };
  const atualizarStatus = async (candidatoId: string, status: string) => {
    await fetch(`/api/batismos/${params.id}/candidatos/${candidatoId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }) });
    carregar();
  };
  const remover = async (candidatoId: string) => { await fetch(`/api/batismos/${params.id}/candidatos/${candidatoId}`, { method: 'DELETE' }); carregar(); };
  const realizar = async () => { const response = await fetch(`/api/batismos/${params.id}/realizar`, { method: 'POST' }); if (response.ok) carregar(); };
  if (!cerimonia) return <div className={styles.page}>Carregando cerimônia…</div>;

  return <div className={styles.page}>
    <Link href="/admin/batismos"><ArrowLeft size={16} /> Voltar para batismos</Link>
    <section className={styles.panel}><div className={styles.toolbar}><div><h1>{cerimonia.local}</h1><p>{new Date(cerimonia.data).toLocaleDateString('pt-BR', { timeZone: 'UTC' })} às {cerimonia.hora} · {cerimonia.ministrante}</p></div><div><Link href={`/admin/batismos/${cerimonia.id}/imprimir`}><Button><Printer size={16} /> Imprimir ficha</Button></Link>{cerimonia.status !== 'REALIZADO' && <Button onClick={realizar}><CheckCircle2 size={16} /> Marcar como realizado</Button>}</div></div><p>Status: {cerimonia.status}</p>{cerimonia.observacoes && <p>{cerimonia.observacoes}</p>}</section>
    <section className={styles.panel}><div className={styles.toolbar}><h2>Candidatos ({cerimonia.candidatos.length})</h2><Button onClick={() => setAdicionar(!adicionar)}><Plus size={16} /> Adicionar candidato</Button></div>
      {adicionar && <form className={styles.form} onSubmit={adicionarCandidato}><label>Membro cadastrado<select value={membroId} onChange={(e) => setMembroId(e.target.value)}><option value="">Candidato sem cadastro</option>{membros.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}</select></label>{!membroId && <div className={styles.formGrid}><label>Nome<input required value={nome} onChange={(e) => setNome(e.target.value)} /></label><label>Telefone<input value={telefone} onChange={(e) => setTelefone(e.target.value)} /></label></div>}<Button type="submit">Salvar candidato</Button></form>}
      <div className={styles.tableWrap}><table><thead><tr><th>Nome</th><th>Telefone</th><th>Status</th><th>Ações</th></tr></thead><tbody>{cerimonia.candidatos.map((c) => <tr key={c.id}><td>{c.membro?.nome || c.nome}</td><td>{c.telefone || '—'}</td><td><select value={c.status} onChange={(e) => atualizarStatus(c.id, e.target.value)}>{estados.map((s) => <option key={s}>{s}</option>)}</select></td><td><button type="button" onClick={() => remover(c.id)} aria-label="Remover candidato"><Trash2 size={16} /></button></td></tr>)}{!cerimonia.candidatos.length && <tr><td colSpan={4} className={styles.empty}>Nenhum candidato cadastrado.</td></tr>}</tbody></table></div>
    </section>
  </div>;
}
