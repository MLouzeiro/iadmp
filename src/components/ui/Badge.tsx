import React from 'react';
import styles from './form.module.css';

export type BadgeVariant =
  | 'gold'
  | 'green'
  | 'red'
  | 'blue'
  | 'gray'
  | 'violet'
  | 'ok'
  | 'warn'
  | 'err'
  | 'info'
  | 'mut';

interface BadgeProps {
  variant?: BadgeVariant;
  children: React.ReactNode;
  className?: string;
}

const variantClass: Record<BadgeVariant, string> = {
  gold: styles.badgeGold,
  green: styles.badgeGreen,
  red: styles.badgeRed,
  blue: styles.badgeBlue,
  gray: styles.badgeGray,
  violet: styles.badgeViolet,
  ok: styles.badgeGreen,
  warn: styles.badgeWarn,
  err: styles.badgeRed,
  info: styles.badgeBlue,
  mut: styles.badgeGray,
};

export default function Badge({ variant = 'mut', children, className }: BadgeProps) {
  return (
    <span className={[styles.badge, variantClass[variant], className].filter(Boolean).join(' ')}>
      {children}
    </span>
  );
}

export function statusBadgeVariant(status: string): BadgeVariant {
  const s = (status || '').toUpperCase();
  if (['ATIVO', 'ATIVA', 'PUBLICADA', 'CONCLUIDO', 'CONCLUÍDO', 'REALIZADA', 'PRONTA', 'APROVADO', 'PAGO', 'OK', 'SIM'].includes(s)) return 'ok';
  if (['INATIVO', 'INATIVA', 'CANCELADO', 'CANCELADA', 'REJEITADO', 'EXPIRADO', 'NÃO', 'NAO', 'ENCERRADA'].includes(s)) return 'err';
  if (['PLANEJADO', 'EM_ANDAMENTO', 'EM PREPARACAO', 'EM_PREPARACAO', 'PENDENTE', 'ALTA', 'URGENTE', 'RASCUNHO'].includes(s)) return 'warn';
  if (['TRANSFERIDO', 'FALECIDO', 'AGUARDANDO', 'ARQUIVADA'].includes(s)) return 'mut';
  return 'info';
}
