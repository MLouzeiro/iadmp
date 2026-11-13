'use client';

import React from 'react';
import styles from './chartbars.module.css';

export interface ChartBarData {
  label: string;
  value: number;
  value2?: number;
}

interface ChartBarsProps {
  data: ChartBarData[];
  formatValue?: (v: number) => string;
  formatValue2?: (v: number) => string;
  legend?: { primary: string; secondary?: string };
  empty?: string;
}

export function ChartBars({ data, formatValue, formatValue2, legend, empty }: ChartBarsProps) {
  if (!data || data.length === 0) {
    return <div className={styles.empty}>{empty || 'Sem dados no período.'}</div>;
  }

  const max = Math.max(
    1,
    ...data.flatMap((d) => [d.value, d.value2 ?? 0].map((v) => Math.abs(v)))
  );

  return (
    <div>
      <div className={styles.chart} role="img" aria-label="Gráfico de barras">
        {data.map((d, i) => (
          <div key={`${d.label}-${i}`} className={styles.col}>
            <strong className={styles.val} title={formatValue ? formatValue(d.value) : String(d.value)}>
              {formatValue ? formatValue(d.value) : d.value}
            </strong>
            <div className={styles.bars}>
              <div
                className={styles.bar}
                style={{ height: `${Math.round((Math.abs(d.value) / max) * 100)}%` }}
              />
              {d.value2 !== undefined && (
                <div
                  className={styles.barAlt}
                  style={{ height: `${Math.round((Math.abs(d.value2) / max) * 100)}%` }}
                  title={formatValue2 ? formatValue2(d.value2) : String(d.value2)}
                />
              )}
            </div>
            <span className={styles.label}>{d.label}</span>
          </div>
        ))}
      </div>
      {legend && (
        <div className={styles.legend}>
          <span>
            <i className={styles.dotPrimary} /> {legend.primary}
          </span>
          {legend.secondary && (
            <span>
              <i className={styles.dotSecondary} /> {legend.secondary}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

export default ChartBars;
