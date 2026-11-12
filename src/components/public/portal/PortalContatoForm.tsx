'use client';

import { useState } from 'react';
import { CheckCircle2, Send } from 'lucide-react';
import ui from '@/components/public/portal/portal-ui.module.css';

const INITIAL = { nome: '', email: '', telefone: '', assunto: '', mensagem: '' };

export default function PortalContatoForm() {
  const [valores, setValores] = useState(INITIAL);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [sucesso, setSucesso] = useState(false);

  function atualizar(campo: keyof typeof INITIAL, valor: string) {
    setValores((atual) => ({ ...atual, [campo]: valor }));
  }

  async function enviar(event: React.FormEvent) {
    event.preventDefault();
    setErro(null);

    if (valores.nome.trim().length < 2) return setErro('Informe seu nome.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valores.email)) return setErro('Informe um e-mail válido.');
    if (valores.mensagem.trim().length < 5) return setErro('Escreva sua mensagem.');

    setEnviando(true);
    try {
      const response = await fetch('/api/public/contato', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(valores),
      });

      if (!response.ok) {
        const data = await response.json().catch(() => null);
        setErro(data?.error || 'Não foi possível enviar sua mensagem.');
        return;
      }

      setSucesso(true);
      setValores(INITIAL);
    } catch {
      setErro('Não foi possível enviar sua mensagem. Tente novamente.');
    } finally {
      setEnviando(false);
    }
  }

  if (sucesso) {
    return (
      <div className={ui.empty} style={{ display: 'grid', justifyItems: 'center', gap: 10, padding: '36px 20px' }}>
        <CheckCircle2 aria-hidden="true" style={{ width: 40, height: 40, color: 'var(--color-primary)' }} />
        <h3 className={ui.panelTitle}>Mensagem enviada!</h3>
        <p>Obrigado pelo contato. Em breve responderemos no e-mail informado.</p>
        <button type="button" className={`${ui.btn} ${ui.btnOutline}`} onClick={() => setSucesso(false)}>
          Enviar outra mensagem
        </button>
      </div>
    );
  }

  return (
    <form className={ui.formGrid} onSubmit={enviar} noValidate>
      <div className={ui.field}>
        <label className={ui.fieldLabel} htmlFor="contato-nome">
          Nome completo *
        </label>
        <input
          id="contato-nome"
          className={ui.input}
          type="text"
          value={valores.nome}
          onChange={(e) => atualizar('nome', e.target.value)}
          placeholder="Seu nome"
          required
        />
      </div>
      <div className={ui.field}>
        <label className={ui.fieldLabel} htmlFor="contato-email">
          E-mail *
        </label>
        <input
          id="contato-email"
          className={ui.input}
          type="email"
          value={valores.email}
          onChange={(e) => atualizar('email', e.target.value)}
          placeholder="voce@email.com"
          required
        />
      </div>
      <div className={ui.field}>
        <label className={ui.fieldLabel} htmlFor="contato-telefone">
          Telefone
        </label>
        <input
          id="contato-telefone"
          className={ui.input}
          type="tel"
          value={valores.telefone}
          onChange={(e) => atualizar('telefone', e.target.value)}
          placeholder="(00) 00000-0000"
        />
      </div>
      <div className={ui.field}>
        <label className={ui.fieldLabel} htmlFor="contato-assunto">
          Assunto
        </label>
        <input
          id="contato-assunto"
          className={ui.input}
          type="text"
          value={valores.assunto}
          onChange={(e) => atualizar('assunto', e.target.value)}
          placeholder="Sobre o que deseja falar?"
        />
      </div>
      <div className={`${ui.field} ${ui.fieldFull}`}>
        <label className={ui.fieldLabel} htmlFor="contato-mensagem">
          Mensagem *
        </label>
        <textarea
          id="contato-mensagem"
          className={ui.textarea}
          value={valores.mensagem}
          onChange={(e) => atualizar('mensagem', e.target.value)}
          placeholder="Escreva sua mensagem..."
          required
        />
      </div>

      {erro && <p className={ui.formErro}>{erro}</p>}

      <div className={ui.fieldFull}>
        <button type="submit" className={`${ui.btn} ${ui.btnPrimary}`} disabled={enviando}>
          <Send aria-hidden="true" />
          {enviando ? 'Enviando...' : 'Enviar mensagem'}
        </button>
      </div>
    </form>
  );
}
