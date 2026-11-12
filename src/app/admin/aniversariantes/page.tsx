'use client';

import { useEffect, useMemo, useState } from 'react';
import { useSession } from 'next-auth/react';
import { Search, Save, MessageCircle } from 'lucide-react';
import PageHead from '@/components/ui/PageHead';
import Button from '@/components/ui/Button';
import { calcularAniversariantes, type AniversarianteInput } from '@/lib/aniversariantes';
import { criarLinkParabens } from '@/lib/whatsapp';
import styles from './aniversariantes.module.css';

interface Pessoa extends AniversarianteInput {}
interface Config { id?: string; congregacaoId: string; lembretesAtivos: boolean; horarioLembrete: string; mensagemModelo: string }
interface Congregacao { id: string; nome: string }
type Aba = 'hoje' | 'semana' | 'mes';

const modeloPadrao = 'Feliz aniversário, {nome}! Com carinho, {igreja}.';

export default function AniversariantesPage() {
  const { data: session } = useSession();
  const master = session?.user?.role === 'SUPER_ADMIN';
  const [pessoas, setPessoas] = useState<Pessoa[]>([]);
  const [aba, setAba] = useState<Aba>('hoje');
  const [busca, setBusca] = useState('');
  const [config, setConfig] = useState<Config | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [congregacoes, setCongregacoes] = useState<Congregacao[]>([]);
  const [congregacaoId, setCongregacaoId] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    const query = congregacaoId ? `?congregacaoId=${encodeURIComponent(congregacaoId)}` : '';
    Promise.all([
      fetch(`/api/aniversariantes${query}`, { signal: controller.signal }).then((r) => r.ok ? r.json() : []),
      fetch(`/api/aniversariantes/configuracao${query}`, { signal: controller.signal }).then((r) => r.ok ? r.json() : []),
      fetch('/api/congregacoes', { signal: controller.signal }).then((r) => r.ok ? r.json() : []),
    ]).then(([lista, configs, congregacoesResp]) => {
      setPessoas(Array.isArray(lista) ? lista : []);
      const atual = Array.isArray(configs) ? configs[0] : null;
      const targetId = congregacaoId || session?.user?.congregacao?.id;
      if (atual) setConfig(atual);
      else if (targetId) setConfig({ congregacaoId: targetId, lembretesAtivos: false, horarioLembrete: '08:00', mensagemModelo: modeloPadrao });
      if (Array.isArray(congregacoesResp)) {
        setCongregacoes(congregacoesResp);
        if (!congregacaoId && master) {
          const selected = localStorage.getItem('iadmp-current-congregacao') || '';
          const initial = selected && congregacoesResp.some((c: Congregacao) => c.id === selected) ? selected : congregacoesResp[0]?.id || '';
          if (initial) {
            setCongregacaoId(initial);
            document.cookie = `iadmp-current-congregacao=${encodeURIComponent(initial)}; path=/; max-age=31536000; samesite=lax`;
          }
        }
      }
      setCarregando(false);
    }).catch(() => setCarregando(false));
    return () => controller.abort();
  }, [congregacaoId, master, session?.user?.congregacao?.id]);

  const aniversariantes = useMemo(() => {
    const janela = aba === 'hoje' ? 0 : aba === 'semana' ? 7 : 31;
    return calcularAniversariantes(pessoas, new Date(), janela, aba === 'mes' ? 'mes' : 'semana')
      .filter((pessoa) => !busca || pessoa.nome.toLocaleLowerCase('pt-BR').includes(busca.toLocaleLowerCase('pt-BR')));
  }, [pessoas, aba, busca]);

  const salvarConfig = async () => {
    if (!config) return;
    setSalvando(true);
    try {
      const response = await fetch('/api/aniversariantes/configuracao', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(config),
      });
      if (response.ok) setConfig(await response.json());
    } finally { setSalvando(false); }
  };

  const igreja = config?.congregacaoId ? 'IADMPMA' : 'IADMPMA';

  return (
    <div className={styles.page}>
      <PageHead title="Aniversariantes" subtitle="Acompanhe as datas e as preferências de contato dos membros." />
      <section className={styles.panel}>
        <div className={styles.toolbar}>
          <div className={styles.tabs} role="tablist" aria-label="Período">
            {(['hoje', 'semana', 'mes'] as Aba[]).map((item) => <button key={item} type="button" role="tab" aria-selected={aba === item} className={aba === item ? styles.tabActive : styles.tab} onClick={() => setAba(item)}>{item === 'hoje' ? 'Hoje' : item === 'semana' ? 'Esta semana' : 'Este mês'}</button>)}
          </div>
          {master && <select aria-label="Filtrar congregação" value={congregacaoId} onChange={(e) => { setCongregacaoId(e.target.value); localStorage.setItem('iadmp-current-congregacao', e.target.value); document.cookie = `iadmp-current-congregacao=${encodeURIComponent(e.target.value)}; path=/; max-age=31536000; samesite=lax`; }}><option value="">Selecione congregação</option>{congregacoes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select>}
          <label className={styles.search}><Search size={16} /><input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar membro" /></label>
        </div>
        <div className={styles.tableWrap}>
          <table><thead><tr><th>Nome</th><th>Idade</th><th>Data</th><th>Congregação</th><th>Telefone</th><th /></tr></thead>
            <tbody>{aniversariantes.map((pessoa) => {
              const link = pessoa.autorizaMensagens ? criarLinkParabens({ telefone: pessoa.telefone, nome: pessoa.nome, igreja, modelo: config?.mensagemModelo || modeloPadrao }) : null;
              return <tr key={pessoa.id}><td>{pessoa.nome}</td><td>{pessoa.idade}</td><td>{pessoa.dataAniversario.toLocaleDateString('pt-BR', { timeZone: 'UTC', day: '2-digit', month: '2-digit' })}</td><td>{pessoa.congregacao?.nome || '—'}</td><td>{pessoa.telefone || '—'}</td><td>{link ? <a className={styles.whatsapp} href={link} target="_blank" rel="noreferrer"><MessageCircle size={15} /> Enviar parabéns</a> : <button type="button" className={styles.disabled} disabled title={pessoa.autorizaMensagens ? 'Telefone não informado' : 'Membro não autorizou mensagens'}>Enviar parabéns</button>}</td></tr>;
            })}{!aniversariantes.length && <tr><td colSpan={6} className={styles.empty}>{carregando ? 'Carregando aniversariantes…' : 'Nenhum aniversariante neste período.'}</td></tr>}</tbody>
          </table>
        </div>
      </section>
      {config && <section className={styles.panel}>
        <h2>Preferências de lembrete</h2>
        <label className={styles.check}><input type="checkbox" checked={config.lembretesAtivos} onChange={(e) => setConfig({ ...config, lembretesAtivos: e.target.checked })} /> Aviso diário para a liderança</label>
        <div className={styles.configGrid}><label>Horário<input type="time" value={config.horarioLembrete} onChange={(e) => setConfig({ ...config, horarioLembrete: e.target.value })} /></label><label>Mensagem modelo<textarea value={config.mensagemModelo} onChange={(e) => setConfig({ ...config, mensagemModelo: e.target.value })} /></label></div>
        <p className={styles.hint}>Variáveis disponíveis: {'{nome}'} e {'{igreja}'}. O envio abre o WhatsApp para revisão antes de enviar.</p>
        <Button onClick={salvarConfig} disabled={salvando}><Save size={16} /> {salvando ? 'Salvando…' : 'Salvar configuração'}</Button>
      </section>}
    </div>
  );
}
