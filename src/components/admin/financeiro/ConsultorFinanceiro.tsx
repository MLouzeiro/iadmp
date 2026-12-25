'use client';

import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import Button from '@/components/ui/Button';
import { formatarDataHora } from '@/lib/datas';
import styles from './consultor.module.css';

type Prioridade = 'alta' | 'media' | 'baixa';

interface Dica {
  prioridade: Prioridade;
  titulo: string;
  texto: string;
}

interface Resposta {
  fonte: 'ia' | 'regras';
  modelo: string | null;
  dicas: Dica[];
  aviso: string;
  mes: string;
  consultasRestantes: number;
  geradoEm: string;
}

const ROTULO: Record<Prioridade, string> = { alta: 'Alta', media: 'Média', baixa: 'Baixa' };

export default function ConsultorFinanceiro() {
  const [pergunta, setPergunta] = useState('');
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState('');
  const [resp, setResp] = useState<Resposta | null>(null);

  async function pedir() {
    setLoading(true);
    setErro('');
    try {
      const body: Record<string, string> = {};
      if (pergunta.trim()) body.pergunta = pergunta.trim();
      const res = await fetch('/api/financeiro/consultor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        const padrao = res.status === 403
          ? 'Você não tem permissão para usar o consultor.'
          : res.status === 429
            ? 'Limite diário de consultas atingido. Tente novamente amanhã.'
            : 'Erro ao consultar o assistente financeiro.';
        throw new Error((d && typeof d.error === 'string' && d.error) || padrao);
      }
      setResp(await res.json());
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao consultar o assistente financeiro.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className={styles.card} aria-label="Consultor financeiro">
      <h3 className={styles.titulo}><Sparkles size={16} /> Consultor financeiro</h3>

      <div className={styles.linha}>
        <div className={styles.campo}>
          <label className={styles.label} htmlFor="consultor-pergunta">Pergunte ao consultor (opcional)</label>
          <input
            id="consultor-pergunta"
            className={styles.input}
            value={pergunta}
            maxLength={500}
            placeholder="Ex.: como reduzir as despesas do próximo mês?"
            onChange={(e) => setPergunta(e.target.value)}
          />
        </div>
        <Button icon={<Sparkles size={15} />} onClick={pedir} disabled={loading}>
          {loading ? 'Consultando...' : 'Pedir dicas'}
        </Button>
      </div>

      {erro && <p className={styles.erro} role="alert">{erro}</p>}

      {resp && (
        <>
          {resp.dicas.length === 0 && <p className={styles.meta}>Nenhuma dica para o período.</p>}
          <ul className={styles.lista}>
            {resp.dicas.map((d, i) => (
              <li key={i} className={styles.dica}>
                <div className={styles.dicaTitulo}>
                  <span className={`${styles.selo} ${styles[d.prioridade] ?? ''}`}>{ROTULO[d.prioridade] ?? d.prioridade}</span>
                  <span>{d.titulo}</span>
                </div>
                <p className={styles.dicaTexto}>{d.texto}</p>
              </li>
            ))}
          </ul>
          <p className={styles.meta}>
            {resp.fonte === 'ia' ? 'Gerado por IA' : 'Gerado por regras automáticas'}
            {' · '}Consultas restantes hoje: {resp.consultasRestantes}
            {resp.geradoEm ? ` · ${formatarDataHora(resp.geradoEm)}` : ''}
          </p>
        </>
      )}

      <p className={styles.aviso}>
        {resp?.aviso || 'Orientação automática, não substitui o contador.'}
      </p>
    </section>
  );
}
