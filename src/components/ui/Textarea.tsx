import React from 'react';
import styles from './form.module.css';

interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  required?: boolean;
  error?: string;
  hint?: string;
}

export default function Textarea({ label, required, error, hint, className, ...props }: TextareaProps) {
  const textareaClass = [styles.textarea, error ? styles.inputError : '', className].filter(Boolean).join(' ');

  if (!label) {
    return <textarea className={textareaClass} aria-invalid={Boolean(error)} {...props} />;
  }

  return (
    <div className={styles.field}>
      <label className={styles.fieldLabel}>
        {label}
        {required && <span className={styles.fieldRequired}>*</span>}
      </label>
      <textarea className={textareaClass} required={required} aria-invalid={Boolean(error)} {...props} />
      {hint && !error && <p className={styles.fieldHint}>{hint}</p>}
      {error && <p className={styles.fieldError}>{error}</p>}
    </div>
  );
}
