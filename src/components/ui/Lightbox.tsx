'use client';

import React, { useEffect } from 'react';
import styles from './lightbox.module.css';

interface LightboxProps {
  open: boolean;
  title?: string;
  onClose: () => void;
  children?: React.ReactNode;
}

export default function Lightbox({ open, title, onClose, children }: LightboxProps) {
  useEffect(() => {
    if (!open) return;

    function aoTeclar(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }

    document.addEventListener('keydown', aoTeclar);
    return () => document.removeEventListener('keydown', aoTeclar);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className={styles.backdrop} onClick={onClose}>
      <button type="button" className={styles.close} onClick={onClose} aria-label="Fechar">✕</button>
      <div className={styles.frame} onClick={(e) => e.stopPropagation()}>
        {title && <div className={styles.title}>{title}</div>}
        <div className={styles.content}>{children}</div>
      </div>
    </div>
  );
}
