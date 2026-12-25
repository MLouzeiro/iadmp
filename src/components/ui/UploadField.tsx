'use client';

import { useRef, useState } from 'react';
import { Upload, Loader2, CheckCircle2, AlertCircle, X } from 'lucide-react';
import styles from './upload-field.module.css';

interface UploadFieldProps {
  organizacaoId: string;
  value: string;
  onChange: (url: string) => void;
  pasta: string;
  entityTipo?: string;
  entityId?: string;
  label?: string;
  accept?: string;
  disabled?: boolean;
  onStatusChange?: (status: 'idle' | 'uploading' | 'ok' | 'erro') => void;
}

const ACCEPT_PADRAO = 'image/jpeg,image/png,image/webp,image/gif,image/x-icon,image/vnd.microsoft.icon';
const MIME_OK = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/x-icon', 'image/vnd.microsoft.icon'];
const TAMANHO_MAX_GLOBAL = 8 * 1024 * 1024; // maior limite server-side (galeria); servidor valida por pasta

export default function UploadField({
  organizacaoId,
  value,
  onChange,
  pasta,
  entityTipo,
  entityId,
  label = 'Enviar imagem',
  accept = ACCEPT_PADRAO,
  disabled = false,
  onStatusChange,
}: UploadFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [progresso, setProgresso] = useState(0);
  const [erro, setErro] = useState<string | null>(null);
  const [sucesso, setSucesso] = useState(false);

  const selecionar = () => inputRef.current?.click();

  const limpar = () => {
    setSucesso(false);
    setErro(null);
    onStatusChange?.('idle');
    onChange('');
  };

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setErro(null);
    setSucesso(false);
    onStatusChange?.('uploading');

    if (!organizacaoId) {
      const msg = 'Selecione a organização antes de enviar o arquivo.';
      setErro(msg);
      onStatusChange?.('erro');
      return;
    }

    if (file.size > TAMANHO_MAX_GLOBAL) {
      const msg = `Arquivo muito grande. Máximo permitido: ${TAMANHO_MAX_GLOBAL / 1024 / 1024} MB.`;
      setErro(msg);
      onStatusChange?.('erro');
      return;
    }

    const aceitos = accept === ACCEPT_PADRAO ? MIME_OK : accept.split(',').map((t) => t.trim());
    if (file.type && !aceitos.includes(file.type)) {
      const msg = aceitos.includes('application/pdf')
        ? 'Tipo de arquivo não permitido. Use imagem (JPEG, PNG, WebP) ou PDF.'
        : 'Tipo de arquivo não permitido. Use JPEG, PNG, WebP, GIF ou ICO.';
      setErro(msg);
      onStatusChange?.('erro');
      return;
    }

    setUploading(true);
    setProgresso(0);
    try {
      const fd = new FormData();
      fd.append('arquivo', file);
      fd.append('organizacaoId', organizacaoId);
      fd.append('pasta', pasta);
      if (entityTipo) fd.append('entityTipo', entityTipo);
      if (entityId) fd.append('entityId', entityId);
      // Arquivo antigo (da mesma pasta) para o servidor limpar após o novo upload
      if (value) fd.append('oldUrl', value);

      const url = await new Promise<string>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', '/api/upload');
        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable) setProgresso(Math.round((ev.loaded / ev.total) * 100));
        };
        xhr.onload = () => {
          let data: { url?: string; error?: string } = {};
          try { data = JSON.parse(xhr.responseText); } catch { /* resposta não JSON */ }
          if (xhr.status >= 200 && xhr.status < 300 && data.url) resolve(data.url);
          else reject(new Error(data.error || 'Erro ao enviar o arquivo.'));
        };
        xhr.onerror = () => reject(new Error('Falha de conexão no upload.'));
        xhr.send(fd);
      });

      onChange(url);
      setSucesso(true);
      setErro(null);
      onStatusChange?.('ok');
    } catch (err) {
      const msg = (err as Error).message || 'Erro ao enviar o arquivo.';
      setErro(msg);
      onStatusChange?.('erro');
    } finally {
      setUploading(false);
      setProgresso(0);
    }
  };

  const bloqueado = disabled || uploading || !organizacaoId;

  return (
    <div className={styles.wrapper}>
      <span className={styles.label}>{label}</span>
      <div className={styles.row}>
        <button
          type="button"
          className={styles.btn}
          onClick={selecionar}
          disabled={bloqueado}
        >
          {uploading ? <Loader2 size={16} className={styles.spin} /> : <Upload size={16} />}
          {uploading ? `Enviando... ${progresso}%` : 'Escolher arquivo'}
        </button>
        {value && !uploading && (
          <button type="button" className={styles.btn} onClick={limpar} disabled={disabled}>
            <X size={16} /> Remover
          </button>
        )}
        <span className={styles.hint}>
          JPEG, PNG, WebP, GIF ou ICO · limite definido por uso
        </span>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept={accept}
        onChange={onFile}
        style={{ display: 'none' }}
        aria-label="Selecionar arquivo para upload"
      />

      {uploading && progresso > 0 && (
        <div className={styles.progresso}>
          <div className={styles.progressoBarra} style={{ width: `${progresso}%` }} />
        </div>
      )}

      {value && !uploading && (
        <div className={styles.preview}>
          {/\.pdf($|\?)/i.test(value) ? (
            <a href={value} target="_blank" rel="noopener noreferrer">Abrir PDF enviado</a>
          ) : (
            <img src={value} alt="Preview do arquivo enviado" />
          )}
          {sucesso && (
            <span className={styles.ok}>
              <CheckCircle2 size={14} /> Enviado com sucesso
            </span>
          )}
        </div>
      )}

      {erro && (
        <div className={styles.erro}>
          <AlertCircle size={14} /> {erro}
        </div>
      )}
    </div>
  );
}
