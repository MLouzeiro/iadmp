import React from 'react';
import styles from './form.module.css';

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  required?: boolean;
  error?: string;
  hint?: string;
}

export default function Input({ label, required, error, hint, className, ...props }: InputProps) {
  const inputClass = [styles.input, error ? styles.inputError : '', className].filter(Boolean).join(' ');

  if (!label) {
    return <input className={inputClass} aria-invalid={Boolean(error)} {...props} />;
  }

  return (
    <div className={styles.field}>
      <label className={styles.fieldLabel}>
        {label}
        {required && <span className={styles.fieldRequired}>*</span>}
      </label>
      <input className={inputClass} required={required} aria-invalid={Boolean(error)} {...props} />
      {hint && !error && <p className={styles.fieldHint}>{hint}</p>}
      {error && <p className={styles.fieldError}>{error}</p>}
    </div>
  );
}
