import React from 'react';
import styles from './surface.module.css';

interface PanelProps {
  children: React.ReactNode;
  title?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
  bodyClassName?: string;
}

export default function Panel({
  children,
  title,
  actions,
  className,
  bodyClassName,
}: PanelProps) {
  return (
    <section className={[styles.panel, className].filter(Boolean).join(' ')}>
      {(title || actions) && (
        <header className={styles.panelHeader}>
          {title && <h3 className={styles.panelTitle}>{title}</h3>}
          {actions && <div className={styles.panelActions}>{actions}</div>}
        </header>
      )}
      <div className={[styles.panelBody, bodyClassName].filter(Boolean).join(' ')}>
        {children}
      </div>
    </section>
  );
}
