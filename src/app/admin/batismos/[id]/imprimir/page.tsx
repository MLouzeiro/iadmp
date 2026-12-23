'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Button from '@/components/ui/Button';
import styles from '@/app/admin/batismos/batismos.module.css';

interface Impressao { id: string; data: string; hora: string; local: string; ministrante: string; congregacao: { nome: string }; candidatos: { id: string; nome: string | null; membro: { nome: string } | null }[] }

export default function ImprimirBatismoPage() {
  const { id } = useParams<{ id: string }>();
  const [cerimonia, setCerimonia] = useState<Impressao | null>(null);
  useEffect(() => { fetch(`/api/batismos/${id}`).then((r) => r.ok ? r.json() : null).then(setCerimonia); }, [id]);
  if (!cerimonia) return <p>Carregando ficha…</p>;
  return <main className={styles.printPage}><Button className="no-print" onClick={() => window.print()}>Imprimir</Button><h1>Ficha de Batismo</h1><p>{cerimonia.congregacao.nome}</p><p>{new Date(cerimonia.data).toLocaleDateString('pt-BR', { timeZone: 'UTC' })} às {cerimonia.hora} · {cerimonia.local}</p><p>Ministrante: {cerimonia.ministrante}</p><h2>Candidatos</h2>{cerimonia.candidatos.map((c, i) => <div className={styles.certificate} key={c.id}><strong>{i + 1}. {c.membro?.nome || c.nome}</strong><p>Registro e assinatura: __________________________________</p></div>)}</main>;
}
