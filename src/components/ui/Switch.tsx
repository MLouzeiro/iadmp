'use client';

import React, { useId } from 'react';
import styles from './switch.module.css';

interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  disabled?: boolean;
  className?: string;
  id?: string;
  name?: string;
}

export default function Switch({
  checked,
  onChange,
  label,
  disabled = false,
  className,
  id,
  name,
}: SwitchProps) {
  const generatedId = useId();
  const inputId = id || generatedId;

  return (
    <label
      className={[styles.label, className].filter(Boolean).join(' ')}
      htmlFor={inputId}
    >
      <span className={styles.control}>
        <input
          id={inputId}
          name={name}
          type="checkbox"
          role="switch"
          className={styles.input}
          checked={checked}
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked)}
        />
        <span className={styles.track} aria-hidden="true">
          <span className={styles.thumb} />
        </span>
      </span>
      {label && <span className={styles.text}>{label}</span>}
    </label>
  );
}
