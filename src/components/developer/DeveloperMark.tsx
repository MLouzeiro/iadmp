import { DEVELOPER_NAME } from '@/components/assistant/knowledge';
import styles from './DeveloperMark.module.css';

interface DeveloperMarkProps {
  compact?: boolean;
  className?: string;
}

export default function DeveloperMark({ compact = false, className }: DeveloperMarkProps) {
  return (
    <span
      className={`${styles.mark} ${compact ? styles.compact : ''} ${className ?? ''}`.trim()}
      title={`Desenvolvido por ${DEVELOPER_NAME}`}
      aria-label={`Desenvolvido por ${DEVELOPER_NAME}`}
    >
      <span className={styles.badge} aria-hidden="true">
        <span className={styles.badgeGlow} />
        <span className={styles.badgeText}>ML</span>
      </span>
      <span className={styles.body}>
        {!compact && <span className={styles.kicker}>Desenvolvido por</span>}
        <span className={styles.name}>{DEVELOPER_NAME}</span>
        {!compact && <span className={styles.meta}>Sistema IADMP</span>}
      </span>
    </span>
  );
}
