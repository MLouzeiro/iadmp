'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { DoorOpen, DoorClosed, CheckCircle2, Hourglass } from 'lucide-react';
import { diasAte, formatarContagem, formatarDataHoraInicio, temHorarioDefinido } from '@/lib/datas';
import styles from './CountdownCard.module.css';
import { calcularTempoRestante, estadoContagem, type EstadoContagem } from '@/lib/countdown';

export interface CountdownCardProps {
  dataEvento: string;
  inscricoesAbremEm?: string | null;
  inscricoesFechamEm?: string | null;
  aceitaInscricoes?: boolean;
  dataFim?: string | null;
  exibirContagemRegressiva?: boolean;
  /** ISO UTC do relógio do servidor — corrige computadores com a hora errada. */
  agoraServidor?: string | null;
}

/** Interpreta ISO completo (com fuso) ou meia-noite UTC como instante (Fortaleza). */
function paraInstante(valor: string, fim = false): Date {
  const dia = valor.slice(0, 10);
  const temHorario = valor.length > 10 && !/T00:00:00(?:\.000)?Z$/.test(valor);
  if (temHorario) return new Date(valor);
  return new Date(`${dia}T${fim ? '23:59:59' : '00:00:00'}-03:00`);
}

/**
 * Relógio do cliente com correção pelo relógio do servidor (agoraServidor).
 * Sempre recalcula por diferença de timestamps (Date.now() + offset) — nunca
 * contador incremental — e refresca ao voltar o foco da aba (visibilitychange).
 * Retorna null até o mount (o relógio só renderiza no cliente, sem erro de hidratação).
 */
function useRelogio(agoraServidor?: string | null): Date | null {
  const [agora, setAgora] = useState<Date | null>(null);
  const offsetRef = useRef(0);

  useEffect(() => {
    if (agoraServidor) {
      const t = Date.parse(agoraServidor);
      offsetRef.current = Number.isNaN(t) ? 0 : t - Date.now();
    } else {
      offsetRef.current = 0;
    }
    const atualizar = () => setAgora(new Date(Date.now() + offsetRef.current));
    const primeiro = window.setTimeout(atualizar, 0);
    const timer = window.setInterval(atualizar, 1000);
    const aoVoltarFoco = () => {
      if (!document.hidden) atualizar();
    };
    document.addEventListener('visibilitychange', aoVoltarFoco);
    return () => {
      window.clearTimeout(primeiro);
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', aoVoltarFoco);
    };
  }, [agoraServidor]);

  return agora;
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
 * - Instante exato do início (dataEvento): dias, horas, minutos e segundos, por 1s.
 * - "Acontecendo agora" do início até dataFim (ou até 3h depois, sem término).
 * - "Sem hora definida" (meia-noite UTC): só os dias restantes e a data.
 * - Chips de inscrições (abertura/fechamento).
 * - Data e horário de início legíveis ("sábado, 21/11/2026 às 19:30").
 */
export default function CountdownCard({
  dataEvento,
  inscricoesAbremEm,
  inscricoesFechamEm,
  aceitaInscricoes = false,
  dataFim,
  exibirContagemRegressiva = true,
  agoraServidor,
}: CountdownCardProps) {
  const agora = useRelogio(agoraServidor);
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

  const temHorario = temHorarioDefinido(dataEvento);
  const dataTexto = formatarDataHoraInicio(dataEvento);

  let live: React.ReactNode = null;
  let encerrado = false;

  if (!agora) {
    // Carregando: esqueleto — nunca "--".
    live = <div className={styles.esqueleto} role="status" aria-label="Calculando contagem" />;
  } else if (temHorario) {
    const inicio = paraInstante(dataEvento);
    const estado: { estado: EstadoContagem } = estadoContagem(
      inicio,
      dataFim ? paraInstante(dataFim, true) : undefined,
      agora
    );
    if (estado.estado === 'FUTURO') {
      const tempo = calcularTempoRestante(inicio, agora);
      if (exibirContagemRegressiva && tempo) {
        live = (
          <div className={styles.liveCountdown} aria-live="off">
            <strong>Começa em</strong>
            <span className={styles.clockNumbers}>
              {[tempo.dias, tempo.horas, tempo.minutos, tempo.segundos].map((n, index) => (
                <span key={index}><b>{String(n).padStart(2, '0')}</b><small>{['dias', 'horas', 'min', 'seg'][index]}</small></span>
              ))}
            </span>
          </div>
        );
      }
    } else if (estado.estado === 'AGORA') {
      live = (
        <div className={styles.liveCountdown} aria-live="off">
          <strong>Acontecendo agora</strong>
        </div>
      );
    } else {
      encerrado = true;
    }
  } else {
    // Sem hora definida: só os dias restantes e a data.
    const dias = diasAte(dataEvento);
    if (dias !== null && dias >= 0) {
      if (exibirContagemRegressiva) {
        live = (
          <div className={styles.liveCountdown} aria-live="off">
            <strong>{dias > 1 ? `Faltam ${dias} dias` : dias === 1 ? 'Falta 1 dia' : 'É hoje'}</strong>
          </div>
        );
      }
    } else {
      encerrado = true;
    }
  }

  if (encerrado && chips.length === 0) return null;

  return (
    <div className={styles.card} aria-label="Contagens regressivas do evento">
      {!encerrado && dataTexto && <p className={styles.dataInicio}>{dataTexto}</p>}
      {live}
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
