import styles from './progress.module.css';

interface ProgressProps {
  value: number;
  max?: number;
  label?: string;
  showValue?: boolean;
  tone?: 'gold' | 'success' | 'danger' | 'info';
  className?: string;
}

export default function Progress({
  value,
  max = 100,
  label,
  showValue = false,
  tone = 'gold',
  className,
}: ProgressProps) {
  const safeMax = max > 0 ? max : 100;
  const percent = Math.min(100, Math.max(0, (value / safeMax) * 100));
  const toneClass = tone === 'gold' ? '' : tone;

  return (
    <div className={[styles.wrapper, toneClass, className].filter(Boolean).join(' ')}>
      {(label || showValue) && (
        <div className={styles.header}>
          {label && <span className={styles.label}>{label}</span>}
          {showValue && <span className={styles.value}>{Math.round(percent)}%</span>}
        </div>
      )}
      <div
        className={styles.track}
        role="progressbar"
        aria-valuenow={Math.round(percent)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label}
      >
        <span className={styles.bar} style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}
