'use client';

import { useState, useEffect } from 'react';
import { signIn } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import styles from './login.module.css';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  useEffect(() => {
    const prevBg = document.body.style.background;
    const prevBgImage = document.body.style.backgroundImage;
    document.body.style.background = 'transparent';
    document.body.style.backgroundImage = 'none';
    return () => {
      document.body.style.background = prevBg;
      document.body.style.backgroundImage = prevBgImage;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    const result = await signIn('credentials', {
      email,
      password,
      redirect: false,
    });

    if (result?.error) {
      setError('Email ou senha incorretos');
      setLoading(false);
    } else {
      router.push('/admin');
    }
  };

  return (
    <div className={styles.page}>
      <aside className={styles.art}>
        <Link href="/" className={styles.brand} aria-label="Voltar ao portal">
          <span className={styles.brandMark}>IA</span>
          <span className={styles.brandName}>
            IAD<span>MP</span>
            <small className={styles.brandSub}>Ministério da Promessa</small>
          </span>
        </Link>

        <div className={styles.artBody}>
          <span className={styles.kicker}>Área restrita</span>
          <h2>Servir com excelência começa aqui.</h2>
          <blockquote>
            “Tudo o que fizerem, façam de todo o coração, como para o Senhor.”
            <span>COLOSSENSES 3:23</span>
          </blockquote>
        </div>

        <p className={styles.artFoot}>
          Acesso exclusivo para líderes, secretaria, tesouraria e equipe de comunicação.
        </p>
      </aside>

      <div className={styles.formWrap}>
        <div className={styles.loginCard}>
          <Link href="/" className={`${styles.brand} ${styles.brandCenter}`} aria-label="Voltar ao portal">
            <span className={styles.brandMark}>IA</span>
            <span className={styles.brandName}>
              IAD<span>MP</span>
              <small className={styles.brandSub}>Painel administrativo</small>
            </span>
          </Link>

          <h1>Bem-vindo de volta</h1>
          <p className={styles.sub}>Entre com suas credenciais para acessar o painel.</p>

          {error && (
            <p className={styles.error} role="alert">
              {error}
            </p>
          )}

          <form onSubmit={handleSubmit} className={styles.form}>
            <div className={styles.field}>
              <label htmlFor="email">E-mail</label>
              <input
                id="email"
                type="email"
                placeholder="seu@email.com"
                autoFocus
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={loading}
              />
            </div>

            <div className={styles.field}>
              <label htmlFor="password">Senha</label>
              <input
                id="password"
                type="password"
                placeholder="••••••••"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={loading}
              />
            </div>

            <button type="submit" className={styles.submit} disabled={loading}>
              {loading ? (
                <span className={styles.loading}>
                  <span className={styles.spinner} />
                  Entrando...
                </span>
              ) : (
                'Entrar no painel'
              )}
            </button>
          </form>

          <p className={styles.back}>
            <Link href="/">← Voltar ao portal</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
