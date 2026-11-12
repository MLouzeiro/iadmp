'use client';

import { ReactNode, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ThemeProvider } from '@/components/theme/ThemeProvider';
import '@/components/public/site/novosite.css';
import styles from './igreja-layout.module.css';

interface IgrejaLayoutProps {
  children: ReactNode;
  params: Promise<{ slug: string }>;
}

export default function IgrejaLayout({ children, params }: IgrejaLayoutProps) {
  const [slug, setSlug] = useState('');
  const pathname = usePathname();

  useEffect(() => {
    params.then((p) => setSlug(p.slug));
  }, [params]);

  const base = `/igreja/${slug}`;
  const tabs = [
    { label: 'Visão geral', href: base },
    { label: 'Programações', href: `${base}/eventos` },
    { label: 'Pregações', href: `${base}/pregacoes` },
    { label: 'Galeria', href: `${base}/galeria` },
    { label: 'Liderança', href: `${base}/lideranca` },
    { label: 'Contato', href: `${base}/contato` },
  ];

  return (
    <ThemeProvider slug={slug || undefined}>
      {slug && (
        <nav className={styles.congregationTabs} aria-label="Seções da congregação">
          <div className={styles.congregationTabsInner}>
            {tabs.map((tab) => {
              const active = tab.href === base
                ? pathname === base
                : pathname === tab.href || pathname.startsWith(`${tab.href}/`);
              return (
                <Link
                  key={tab.href}
                  href={tab.href}
                  className={`${styles.congregationTab} ${active ? styles.congregationTabActive : ''}`}
                  aria-current={active ? 'page' : undefined}
                >
                  {tab.label}
                </Link>
              );
            })}
          </div>
        </nav>
      )}
      {children}
    </ThemeProvider>
  );
}
