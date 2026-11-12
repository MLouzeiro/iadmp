'use client';

import React, { useEffect } from 'react';
import UploadField from './UploadField';
import styles from './modal.module.css';

export interface ModalField {
  name: string;
  label: string;
  type?: 'text' | 'email' | 'number' | 'date' | 'textarea' | 'select' | 'checkbox' | 'multiselect' | 'time' | 'url' | 'tel' | 'upload';
  value?: string | number | boolean | string[];
  options?: { value: string; label: string }[];
  placeholder?: string;
  required?: boolean;
  full?: boolean;
  rows?: number;
  min?: number;
  max?: number;
  step?: number;
  pasta?: string;
  entityTipo?: string;
  uploadLabel?: string;
}

interface ModalProps {
  open: boolean;
  title: string;
  description?: string;
  fields?: ModalField[];
  values?: Record<string, string | number | boolean | string[]>;
  onChange?: (name: string, value: string | number | boolean) => void;
  onClose: () => void;
  onSave?: () => void;
  saveLabel?: string;
  saveDisabled?: boolean;
  danger?: boolean;
  size?: 'sm' | 'md' | 'lg';
  uploadOrganizacaoId?: string;
  children?: React.ReactNode;
}

export default function Modal({
  open,
  title,
  description,
  fields,
  values = {},
  onChange,
  onClose,
  onSave,
  saveLabel = 'Salvar',
  saveDisabled,
  danger,
  size = 'md',
  uploadOrganizacaoId,
  children,
}: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className={styles.backdrop} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div
        className={[
          styles.modal,
          size === 'sm' ? styles.modalSm : '',
          size === 'lg' ? styles.modalLg : '',
        ].filter(Boolean).join(' ')}
        role="dialog"
        aria-modal="true"
      >
        <div className={styles.header}>
          <div className={styles.headerText}>
            <h3 className={styles.title}>{title}</h3>
            {description && <p className={styles.desc}>{description}</p>}
          </div>
          <button type="button" className={styles.close} onClick={onClose} aria-label="Fechar">
            ✕
          </button>
        </div>
        <div className={styles.body}>
          {fields && fields.length > 0 && (
            <div className={styles.grid}>
              {fields.map((f) => {
                const val = values[f.name] ?? f.value ?? '';
                const set = (v: string | number | boolean | string[]) =>
                  onChange?.(f.name, v as string | number | boolean);
                const fieldClass = f.full ? `${styles.field} ${styles.fieldFull}` : styles.field;
                return (
                  <div key={f.name} className={fieldClass}>
                    <label className={styles.label}>
                      {f.label}
                      {f.required && <span className={styles.req}>*</span>}
                    </label>
                    {f.type === 'textarea' ? (
                      <textarea
                        className={styles.textarea}
                        value={String(val)}
                        placeholder={f.placeholder}
                        rows={f.rows}
                        onChange={(e) => set(e.target.value)}
                      />
                    ) : f.type === 'select' ? (
                      <select className={styles.select} value={String(val)} onChange={(e) => set(e.target.value)}>
                        {f.placeholder && (
                          <option value="" disabled={f.required}>{f.placeholder}</option>
                        )}
                        {(f.options || []).map((o) => (
                          <option key={o.value} value={o.value}>{o.label}</option>
                        ))}
                      </select>
                    ) : f.type === 'checkbox' ? (
                      <label className={styles.check}>
                        <input
                          type="checkbox"
                          checked={Boolean(val)}
                          onChange={(e) => set(e.target.checked)}
                        />
                        <span>{f.placeholder || 'Ativo'}</span>
                      </label>
                    ) : f.type === 'multiselect' ? (
                      <div className={styles.multiselect}>
                        <select
                          className={styles.select}
                          multiple
                          value={(Array.isArray(val) ? val : []) as string[]}
                          onChange={(e) => {
                            const selected = Array.from(e.target.selectedOptions).map(o => o.value);
                            set(selected);
                          }}
                        >
                          {(f.options || []).map((o) => (
                            <option key={o.value} value={o.value}>{o.label}</option>
                          ))}
                        </select>
                        <small style={{ color: 'var(--text-muted)', fontSize: '0.7rem', display: 'block', marginTop: '0.25rem' }}>
                          Segure Ctrl/Cmd para selecionar múltiplos
                        </small>
                      </div>
                    ) : f.type === 'upload' ? (
                      <UploadField
                        organizacaoId={uploadOrganizacaoId || ''}
                        value={typeof val === 'string' ? val : ''}
                        onChange={(url) => set(url)}
                        pasta={f.pasta || 'uploads'}
                        entityTipo={f.entityTipo}
                        label={f.uploadLabel || 'Enviar imagem'}
                      />
                    ) : (
                      <input
                        className={styles.input}
                        type={f.type || 'text'}
                        value={String(val)}
                        placeholder={f.placeholder}
                        min={f.min}
                        max={f.max}
                        step={f.step}
                        onChange={(e) => set(f.type === 'number' ? Number(e.target.value) : e.target.value)}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          )}
          {children}
        </div>
        <div className={styles.actions}>
          <button type="button" className={styles.btnCancel} onClick={onClose}>Cancelar</button>
          {onSave && (
            <button
              type="button"
              className={danger ? styles.btnDanger : styles.btnSave}
              onClick={onSave}
              disabled={saveDisabled}
            >
              {saveLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
