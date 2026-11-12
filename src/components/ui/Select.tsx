import React from 'react';
import styles from './form.module.css';

interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  required?: boolean;
  options: { value: string; label: string }[];
  error?: string;
  hint?: string;
}

export default function Select({ label, required, options, error, hint, className, ...props }: SelectProps) {
  const selectClass = [styles.select, error ? styles.inputError : '', className].filter(Boolean).join(' ');

  if (!label) {
    return (
      <select className={selectClass} aria-invalid={Boolean(error)} {...props}>
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>{opt.label}</option>
        ))}
      </select>
    );
  }

  return (
    <div className={styles.field}>
      <label className={styles.fieldLabel}>
        {label}
        {required && <span className={styles.fieldRequired}>*</span>}
      </label>
      <select className={selectClass} required={required} aria-invalid={Boolean(error)} {...props}>
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>{opt.label}</option>
        ))}
      </select>
      {hint && !error && <p className={styles.fieldHint}>{hint}</p>}
      {error && <p className={styles.fieldError}>{error}</p>}
    </div>
  );
}
