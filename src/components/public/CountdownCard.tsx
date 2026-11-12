'use client';

import { useEffect, useMemo, useState } from 'react';
import { DoorOpen, DoorClosed, CheckCircle2, Hourglass } from 'lucide-react';
import { diasAte, formatarContagem } from '@/lib/datas';
import styles from './CountdownCard.module.css';
import { calcularTempoRestante, type TempoRestante } from '@/lib/countdown';

export interface CountdownCardProps {
  dataEvento: string;
  inscricoesAbremEm?: string | null;
  inscricoesFechamEm?: string | null;
  aceitaInscricoes?: boolean;
  dataFim?: string | null;
  exibirContagemRegressiva?: boolean;
}

function dataEventoLocal(valor: string, fim = false) {
  const dia = valor.slice(0, 10);
  const temHorario = valor.length > 10 && !/T00:00:00(?:\.000)?Z$/.test(valor);
  if (temHorario) return new Date(valor);
  return new Date(`${dia}T${fim ? '23:59:59' : '00:00:00'}-03:00`);
}

function useContagem(dataEvento: string, dataFim?: string | null) {
  const [agora, setAgora] = useState<Date | null>(null);
  useEffect(() => {
    const atualizar = () => setAgora(new Date());
    atualizar();
    const timer = window.setInterval(atualizar, 1000);
    return () => window.clearInterval(timer);
  }, []);
  if (!agora || !dataEvento) return { tempo: null as TempoRestante | null, acontecendo: false, encerrado: false };
  const inicio = dataEventoLocal(dataEvento);
  const fim = dataFim ? dataEventoLocal(dataFim, true) : dataEventoLocal(dataEvento, true);
  if (agora < inicio) return { tempo: calcularTempoRestante(inicio, agora), acontecendo: false, encerrado: false };
  if (agora <= fim) return { tempo: null, acontecendo: true, encerrado: false };
  return { tempo: null, acontecendo: false, encerrado: true };
}

function Chip({
  icon,
  label,
  tone = 'neutral',
}: {
  icon: React.ReactNode;
  label: string;
  tone?: 'neutral' | 'accent' | 'success' | 'danger' | 'warning';
}) {
  return (
    <span className={`${styles.chip} ${styles[tone]}`}>
      <span className={styles.icon}>{icon}</span>
      {label}
    </span>
  );
}

/**
 * Contagens regressivas de um evento:
 * - Dias at\u00e9 o evento (dataEvento)
 * - Dias at\u00e9 a abertura das inscri\u00e7\u00f5es (inscricoesAbremEm)
 * - Dias at\u00e9 o fechamento das inscri\u00e7\u00f5es (inscricoesFechamEm)
 */
export default function CountdownCard({
  dataEvento,
  inscricoesAbremEm,
  inscricoesFechamEm,
  aceitaInscricoes = false,
  dataFim,
  exibirContagemRegressiva = true,
}: CountdownCardProps) {
  const contagem = useContagem(dataEvento, dataFim);
  const chips = useMemo(() => {
    const out: { key: string; icon: React.ReactNode; label: string; tone: 'neutral' | 'accent' | 'success' | 'danger' | 'warning' }[] = [];

    // Os chips de inscrição continuam disponíveis quando a contagem principal está desligada.

    if (aceitaInscricoes) {
      const diasAbre = diasAte(inscricoesAbremEm ?? null);
      const diasFecha = diasAte(inscricoesFechamEm ?? null);

      if (diasAbre !== null && diasAbre > 0) {
        out.push({
          key: 'abre',
          icon: <DoorOpen size={16} />,
          label: `Inscri\u00e7\u00f5es abrem ${formatarContagem(diasAbre)}`,
          tone: 'warning',
        });
      } else if (diasAbre !== null && diasAbre <= 0 && diasFecha !== null && diasFecha >= 0) {
        out.push({
          key: 'abertas',
          icon: <Hourglass size={16} />,
          label: diasFecha === 0 ? 'Inscri\u00e7\u00f5es encerram hoje' : `Inscri\u00e7\u00f5es encerram ${formatarContagem(diasFecha)}`,
          tone: 'success',
        });
      } else if (diasFecha !== null && diasFecha < 0) {
        out.push({
          key: 'fechadas',
          icon: <DoorClosed size={16} />,
          label: 'Inscri\u00e7\u00f5es encerradas',
          tone: 'danger',
        });
      }
    }

    return out;
  }, [inscricoesAbremEm, inscricoesFechamEm, aceitaInscricoes]);

  const mostrarLive = exibirContagemRegressiva && !contagem.encerrado && Boolean(contagem.tempo || contagem.acontecendo);
  if (chips.length === 0 && !mostrarLive) return null;

  return (
    <div className={styles.card} aria-label="Contagens regressivas do evento">
      {mostrarLive && (
        <div className={styles.liveCountdown} aria-live="polite">
          {contagem.acontecendo ? <strong>Acontecendo agora</strong> : contagem.tempo && (
            <><strong>Começa em</strong><span className={styles.clockNumbers}>
              {[contagem.tempo.dias, contagem.tempo.horas, contagem.tempo.minutos, contagem.tempo.segundos].map((n, index) => (
                <span key={index}><b>{String(n).padStart(2, '0')}</b><small>{['dias', 'horas', 'min', 'seg'][index]}</small></span>
              ))}
            </span></>
          )}
        </div>
      )}
      {chips.filter((chip) => chip.key !== 'evento').map((c) => (
        <Chip key={c.key} icon={c.icon} label={c.label} tone={c.tone} />
      ))}
    </div>
  );
}

/**
 * Badge compacto para listas — mostra apenas o dado mais relevante.
 */
export function CountdownBadge({
  dataEvento,
  inscricoesAbremEm,
  inscricoesFechamEm,
  aceitaInscricoes = false,
  exibirContagemRegressiva = true,
}: CountdownCardProps) {
  const { label, tone } = useMemo(() => {
    const diasEvento = diasAte(dataEvento);
    const diasAbre = aceitaInscricoes ? diasAte(inscricoesAbremEm ?? null) : null;
    const diasFecha = aceitaInscricoes ? diasAte(inscricoesFechamEm ?? null) : null;

    if (aceitaInscricoes && diasAbre !== null && diasAbre > 0) {
      return { label: `Inscri\u00e7\u00f5es ${formatarContagem(diasAbre)}`, tone: 'warning' as const };
    }
    if (aceitaInscricoes && diasFecha !== null && diasFecha >= 0) {
      return { label: diasFecha === 0 ? 'Inscri\u00e7\u00f5es encerram hoje' : `Inscri\u00e7\u00f5es at\u00e9 ${formatarContagem(diasFecha)}`, tone: 'success' as const };
    }
    if (aceitaInscricoes && diasFecha !== null && diasFecha < 0) {
      return { label: 'Inscri\u00e7\u00f5es encerradas', tone: 'danger' as const };
    }
    if (exibirContagemRegressiva && diasEvento !== null) {
      return {
        label: diasEvento > 0 ? `Faltam ${formatarContagem(diasEvento).replace('em ', '')}` : diasEvento === 0 ? 'Hoje' : 'Encerrado',
        tone: diasEvento > 0 ? ('accent' as const) : diasEvento === 0 ? ('success' as const) : ('neutral' as const),
      };
    }
    return { label: '', tone: 'neutral' as const };
  }, [dataEvento, inscricoesAbremEm, inscricoesFechamEm, aceitaInscricoes, exibirContagemRegressiva]);

  if (!label) return null;

  return (
    <span className={`${styles.chip} ${styles[tone]} ${styles.badge}`}>
      <CheckCircle2 size={12} />
      {label}
    </span>
  );
}
