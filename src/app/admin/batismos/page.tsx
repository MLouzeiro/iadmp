'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Plus, Search, Users, CalendarDays, CheckCircle2 } from 'lucide-react';
import PageHead from '@/components/ui/PageHead';
import Button from '@/components/ui/Button';
import styles from './batismos.module.css';

interface Cerimonia { id: string; data: string; hora: string; local: string; ministrante: string; status: string; congregacao: { nome: string }; candidatos: { id: string; status: string }[] }
interface ListaResponse { cerimonias: Cerimonia[]; kpis: { proximas: number; inscritos: number; batizadosNoAno: number } }

export default function BatismosPage() {
  const [dados, setDados] = useState<ListaResponse>({ cerimonias: [], kpis: { proximas: 0, inscritos: 0, batizadosNoAno: 0 } });
  const [busca, setBusca] = useState('');
  const [status, setStatus] = useState('');
  const [pagina, setPagina] = useState(1);
  const [abrir, setAbrir] = useState(false);
  const [form, setForm] = useState({ data: '', hora: '', local: '', ministrante: '', observacoes: '' });
  const [carregando, setCarregando] = useState(true);

  const carregar = useCallback(() => {
    fetch(`/api/batismos${status ? `?status=${encodeURIComponent(status)}` : ''}`).then((r) => r.ok ? r.json() : null).then((r) => r && setDados(r)).finally(() => setCarregando(false));
  }, [status]);
  useEffect(() => { carregar(); }, [carregar]);

  const lista = useMemo(() => dados.cerimonias.filter((item) => `${item.local} ${item.ministrante} ${item.congregacao?.nome || ''}`.toLocaleLowerCase('pt-BR').includes(busca.toLocaleLowerCase('pt-BR'))), [dados, busca]);
  const paginas = Math.max(1, Math.ceil(lista.length / 6));
  const visiveis = lista.slice((pagina - 1) * 6, pagina * 6);
  const criar = async (event: React.FormEvent) => {
    event.preventDefault();
    const result = await fetch('/api/batismos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
    if (result.ok) { setAbrir(false); setForm({ data: '', hora: '', local: '', ministrante: '', observacoes: '' }); carregar(); }
  };

  return <div className={styles.page}>
    <PageHead title="Batismos" subtitle="Cerimônias e preparação de candidatos por congregação." actions={<Button onClick={() => setAbrir(!abrir)}><Plus size={16} /> Nova cerimônia</Button>} />
    <div className={styles.kpis}><div><CalendarDays /><small>Próximas cerimônias</small><strong>{dados.kpis.proximas}</strong></div><div><Users /><small>Candidatos inscritos</small><strong>{dados.kpis.inscritos}</strong></div><div><CheckCircle2 /><small>Batizados no ano</small><strong>{dados.kpis.batizadosNoAno}</strong></div></div>
    {abrir && <div className={styles.modalBackdrop} onClick={() => setAbrir(false)}><form className={styles.form} onClick={(e) => e.stopPropagation()} onSubmit={criar}><h2>Nova cerimônia</h2><div className={styles.formGrid}><label>Data<input required type="date" value={form.data} onChange={(e) => setForm({ ...form, data: e.target.value })} /></label><label>Hora<input required type="time" value={form.hora} onChange={(e) => setForm({ ...form, hora: e.target.value })} /></label><label>Local<input required value={form.local} onChange={(e) => setForm({ ...form, local: e.target.value })} /></label><label>Ministrante<input required value={form.ministrante} onChange={(e) => setForm({ ...form, ministrante: e.target.value })} /></label></div><label>Observações<textarea value={form.observacoes} onChange={(e) => setForm({ ...form, observacoes: e.target.value })} /></label><Button type="submit">Salvar cerimônia</Button></form></div>}
    <section className={styles.panel}><div className={styles.toolbar}><label className={styles.search}><Search size={16} /><input value={busca} onChange={(e) => { setBusca(e.target.value); setPagina(1); }} placeholder="Buscar local ou ministrante" /></label><select value={status} onChange={(e) => { setStatus(e.target.value); setPagina(1); }}><option value="">Todos os status</option>{['PLANEJADO','CONFIRMADO','REALIZADO','CANCELADO'].map((s) => <option key={s}>{s}</option>)}</select></div>
      <div className={styles.tableWrap}><table><thead><tr><th>Data</th><th>Cerimônia</th><th>Congregação</th><th>Candidatos</th><th>Status</th><th /></tr></thead><tbody>{visiveis.map((item) => <tr key={item.id}><td>{new Date(item.data).toLocaleDateString('pt-BR', { timeZone: 'UTC' })} · {item.hora}</td><td><strong>{item.local}</strong><small>{item.ministrante}</small></td><td>{item.congregacao?.nome}</td><td>{item.candidatos.length}</td><td><span className={styles.status}>{item.status}</span></td><td><Link href={`/admin/batismos/${item.id}`}>Abrir</Link></td></tr>)}{lista.length === 0 && <tr><td colSpan={6} className={styles.empty}>{carregando ? 'Carregando…' : 'Nenhuma cerimônia encontrada.'}</td></tr>}</tbody></table></div>
      {paginas > 1 && <div className={styles.pagination}><Button variant="secondary" disabled={pagina <= 1} onClick={() => setPagina(pagina - 1)}>Anterior</Button><span>{pagina} / {paginas}</span><Button variant="secondary" disabled={pagina >= paginas} onClick={() => setPagina(pagina + 1)}>Próxima</Button></div>}
    </section>
  </div>;
}
