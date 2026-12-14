'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ArrowRight,
  CalendarDays,
  Camera,
  Mail,
  MapPin,
  Menu,
  Moon,
  Phone,
  Search,
  Sun,
  Users,
  Video,
  X,
} from 'lucide-react';
import { useTheme } from '@/components/theme/ThemeProvider';
import DeveloperMark from '@/components/developer/DeveloperMark';
import { resolveChurchLogo } from '@/lib/church-logo';
import { PORTAL_NAV, isPortalNavActive } from '@/components/public/portal/portal-nav';
import type { CongregacaoPublica, FooterInfo } from '@/components/public/portal/portal-types';
import ui from '@/components/public/portal/portal-ui.module.css';
import styles from '@/components/public/portal/PortalShell.module.css';

function onlyDigits(value: string | null | undefined) {
  return (value || '').replace(/\D/g, '');
}

function buildWhatsappUrl(value: string | null | undefined) {
  const digits = onlyDigits(value);
  return digits ? `https://wa.me/${digits}` : null;
}

export default function PortalShell({ children, slug }: { children: React.ReactNode; slug?: string }) {
  const pathname = usePathname();
  const { tema, toggleTheme } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [footerInfo, setFooterInfo] = useState<FooterInfo | null>(null);
  const [congregacoes, setCongregacoes] = useState<CongregacaoPublica[]>([]);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const controller = new AbortController();

    Promise.all([
      fetch(`/api/public/footer-info${slug ? `?slug=${encodeURIComponent(slug)}` : ''}`, { signal: controller.signal }).then((res) => (res.ok ? res.json() : null)),
      slug ? Promise.resolve(null) : fetch('/api/public/congregacoes', { signal: controller.signal }).then((res) => (res.ok ? res.json() : null)),
    ])
      .then(([footer, congregacoesData]) => {
        setFooterInfo(footer && typeof footer === 'object' ? footer : null);
        setCongregacoes(Array.isArray(congregacoesData?.organizacoes) ? congregacoesData.organizacoes : []);
      })
      .catch((error) => {
        if (error?.name !== 'AbortError') {
          setFooterInfo(null);
          setCongregacoes([]);
        }
      });

    return () => controller.abort();
  }, [slug]);

  useEffect(() => {
    if (!searchOpen) return;
    const timer = window.setTimeout(() => searchInputRef.current?.focus(), 40);
    return () => window.clearTimeout(timer);
  }, [searchOpen]);

  useEffect(() => {
    const isOverlayOpen = menuOpen || searchOpen;
    if (!isOverlayOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        setSearchOpen(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [menuOpen, searchOpen]);

  const nomeIgreja = footerInfo?.nomeIgreja || 'IADMP — Ministério da Promessa';
  const [brandTitle, brandSub] = useMemo(() => {
    const partes = nomeIgreja.split('—').map((parte) => parte.trim()).filter(Boolean);
    if (partes.length > 1) return [partes[0], partes.slice(1).join(' — ')];

    const palavras = nomeIgreja.split(/\s+/).filter(Boolean);
    const conectores = new Set(['de', 'da', 'do', 'das', 'dos', 'e']);
    const sigla = palavras
      .filter((palavra) => !conectores.has(palavra.toLowerCase()))
      .map((palavra) => palavra[0])
      .join('')
      .slice(0, 6)
      .toUpperCase();

    return [sigla || 'IADMP', palavras.slice(-3).join(' ') || 'Portal da igreja'];
  }, [nomeIgreja]);

  const whatsappUrl = buildWhatsappUrl(footerInfo?.rodapeWhatsapp);
  const email = footerInfo?.rodapeEmail || null;
  const telefone = footerInfo?.rodapeTelefone || null;
  const endereco = footerInfo?.rodapeEndereco || null;
  const descricao =
    footerInfo?.rodapeDescricao ||
    'Uma igreja que acolhe, ensina e caminha junto. Venha conhecer a nossa família.';

  const socialLinks = [
    footerInfo?.rodapeInstagram ? { href: footerInfo.rodapeInstagram, label: 'Instagram', Icon: Camera } : null,
    footerInfo?.rodapeFacebook ? { href: footerInfo.rodapeFacebook, label: 'Facebook', Icon: Users } : null,
    footerInfo?.rodapeYoutube ? { href: footerInfo.rodapeYoutube, label: 'YouTube', Icon: Video } : null,
  ].filter(Boolean) as { href: string; label: string; Icon: typeof Camera }[];

  const shellHref = (href: string) => slug ? `/igreja/${slug}${href === '/' ? '' : href}` : href;
  const isNavActive = (href: string) => href === '/'
    ? pathname === shellHref('/')
    : isPortalNavActive(pathname, shellHref(href));
  const shellNav = slug ? PORTAL_NAV.filter((item) => item.href !== '/sobre') : PORTAL_NAV;
  const filteredNav = shellNav.filter((item) =>
    item.label.toLowerCase().includes(query.trim().toLowerCase())
  );

  const currentYear = new Date().getFullYear();
  const brandLogo = resolveChurchLogo(slug);

  return (
    <div className={styles.shell}>
      <header className={styles.siteHeader}>
        <div className={styles.topbar}>
          <div className={`${ui.container} ${styles.topbarInner}`}>
            <div className={styles.topbarInfo}>
              {endereco && (
                <span>
                  <MapPin aria-hidden="true" />
                  {endereco}
                </span>
              )}
              {telefone && (
                <a href={`tel:${onlyDigits(telefone)}`}>
                  <Phone aria-hidden="true" />
                  {telefone}
                </a>
              )}
              {email && (
                <a href={`mailto:${email}`}>
                  <Mail aria-hidden="true" />
                  {email}
                </a>
              )}
              {!endereco && !telefone && !email && <span>Bem-vindo ao portal da igreja</span>}
            </div>
            {socialLinks.length > 0 && (
              <div className={styles.topbarSocial}>
                {socialLinks.map(({ href, label, Icon }) => (
                  <a key={label} href={href} target="_blank" rel="noopener noreferrer" aria-label={label}>
                    <Icon aria-hidden="true" />
                  </a>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className={styles.navbar}>
          <div className={`${ui.container} ${styles.navInner}`}>
            <Link href={shellHref('/')} className={styles.brand} aria-label={`${brandTitle} — página inicial`}>
              <span className={styles.brandMark}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={brandLogo} alt="" className={styles.brandLogo} aria-hidden="true" />
              </span>
              <span className={styles.brandText}>
                <span className={styles.brandName}>
                  {brandTitle.slice(0, -2)}
                  <span className={styles.brandAccent}>{brandTitle.slice(-2)}</span>
                </span>
                <span className={styles.brandSub}>{brandSub}</span>
              </span>
            </Link>

            <nav className={styles.navLinks} aria-label="Navegação principal">
              {shellNav.map((item) => (
                <Link
                  key={item.href}
                  href={shellHref(item.href)}
                  className={`${styles.navLink} ${isNavActive(item.href) ? styles.navLinkActive : ''}`}
                >
                  {item.label}
                </Link>
              ))}
            </nav>

            <div className={styles.navActions}>
              <button
                type="button"
                className={styles.iconBtn}
                onClick={() => setSearchOpen(true)}
                aria-label="Buscar no portal"
              >
                <Search aria-hidden="true" />
              </button>
              <button
                type="button"
                className={styles.iconBtn}
                onClick={toggleTheme}
                aria-label={tema === 'light' ? 'Ativar tema escuro' : 'Ativar tema claro'}
              >
                {tema === 'light' ? <Moon aria-hidden="true" /> : <Sun aria-hidden="true" />}
              </button>
              <Link href={shellHref('/contato')} className={`${ui.btn} ${ui.btnGhost} ${styles.hideSm}`}>
                Agendar visita
              </Link>
              <Link href="/admin/login" className={`${ui.btn} ${ui.btnPrimary}`}>
                Painel
              </Link>
              <button
                type="button"
                className={`${styles.iconBtn} ${styles.hamburger}`}
                onClick={() => setMenuOpen((open) => !open)}
                aria-label={menuOpen ? 'Fechar menu' : 'Abrir menu'}
                aria-expanded={menuOpen}
                aria-controls="portal-mobile-drawer"
              >
                {menuOpen ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
              </button>
            </div>
          </div>
        </div>
      </header>

      <div
        className={`${styles.drawerBackdrop} ${menuOpen ? styles.drawerBackdropOpen : ''}`}
        onClick={() => setMenuOpen(false)}
        aria-hidden="true"
      />
      <aside
        id="portal-mobile-drawer"
        className={`${styles.drawer} ${menuOpen ? styles.drawerOpen : ''}`}
        aria-hidden={!menuOpen}
      >
        <div className={styles.drawerHead}>
          <span className={styles.drawerTitle}>Navegação</span>
          <button type="button" className={styles.drawerClose} onClick={() => setMenuOpen(false)} aria-label="Fechar menu">
            <X aria-hidden="true" />
          </button>
        </div>
        <nav className={styles.drawerNav} aria-label="Navegação mobile">
          {shellNav.map((item) => (
            <Link
              key={item.href}
              href={shellHref(item.href)}
              className={`${styles.drawerLink} ${isNavActive(item.href) ? styles.drawerLinkActive : ''}`}
              onClick={() => setMenuOpen(false)}
            >
              {item.label}
              <ArrowRight aria-hidden="true" />
            </Link>
          ))}
        </nav>
        <div className={styles.drawerFoot}>
          <Link href={shellHref('/contato')} className={`${ui.btn} ${ui.btnPrimary} ${ui.btnBlock}`} onClick={() => setMenuOpen(false)}>
            <CalendarDays aria-hidden="true" />
            Agendar uma visita
          </Link>
          <button
            type="button"
            className={`${ui.btn} ${ui.btnGhost} ${ui.btnBlock}`}
            onClick={() => {
              setMenuOpen(false);
              setSearchOpen(true);
            }}
          >
            <Search aria-hidden="true" />
            Buscar no portal
          </button>
        </div>
      </aside>

      {searchOpen && (
        <div className={styles.searchOverlay} onClick={() => setSearchOpen(false)}>
          <div
            className={styles.searchModal}
            role="dialog"
            aria-modal="true"
            aria-label="Buscar no portal"
            onClick={(event) => event.stopPropagation()}
          >
            <div className={styles.searchTop}>
              <Search aria-hidden="true" />
              <input
                ref={searchInputRef}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Ir para uma página do portal..."
                aria-label="Buscar página"
              />
              <button type="button" onClick={() => setSearchOpen(false)} aria-label="Fechar busca">
                <X aria-hidden="true" />
              </button>
            </div>
            <div className={styles.searchBody}>
              <span className={styles.searchLabel}>{query ? 'Resultados' : 'Acesso rápido'}</span>
              {filteredNav.length > 0 ? (
                filteredNav.map((item) => (
                  <Link key={item.href} href={shellHref(item.href)} className={styles.searchItem} onClick={() => setSearchOpen(false)}>
                    <span>{item.label}</span>
                    <ArrowRight aria-hidden="true" />
                  </Link>
                ))
              ) : (
                <p className={styles.searchEmpty}>Nenhuma página encontrada para “{query}”.</p>
              )}
            </div>
          </div>
        </div>
      )}

      <main className={styles.main}>{children}</main>

      <footer className={styles.footer}>
        <div className={ui.container}>
          <div className={styles.footerGrid}>
            <div>
              <Link href={shellHref('/')} className={styles.footerBrand}>
                <span className={styles.brandMark}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={brandLogo} alt="" className={styles.brandLogo} aria-hidden="true" />
                </span>
                <span>
                  <span className={styles.footerBrandName}>{brandTitle}</span>
                  <span className={styles.brandSub}>{brandSub}</span>
                </span>
              </Link>
              <p className={styles.footerText}>{descricao}</p>
              {socialLinks.length > 0 && (
                <div className={styles.footerSocial}>
                  {socialLinks.map(({ href, label, Icon }) => (
                    <a key={label} href={href} target="_blank" rel="noopener noreferrer" aria-label={label}>
                      <Icon aria-hidden="true" />
                    </a>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h4 className={styles.footerTitle}>Navegação</h4>
              <div className={styles.footerLinks}>
                {shellNav.map((item) => (
                  <Link key={item.href} href={shellHref(item.href)}>
                    {item.label}
                  </Link>
                ))}
              </div>
            </div>

            <div>
              <h4 className={styles.footerTitle}>Programações</h4>
              <div className={styles.footerLinks}>
                <Link href={shellHref('/eventos')}>Agenda da igreja</Link>
                <Link href={shellHref('/pregacoes')}>Pregações</Link>
                <Link href={shellHref('/galeria')}>Galeria</Link>
                <Link href={shellHref('/lideranca')}>Liderança</Link>
                {!slug && congregacoes[0]?.slug && <Link href={`/igreja/${congregacoes[0].slug}`}>Portal da congregação</Link>}
              </div>
            </div>

            <div>
              <h4 className={styles.footerTitle}>Fique por dentro</h4>
              <p className={styles.footerText}>
                Acompanhe a agenda, as mensagens e os momentos da nossa igreja.
              </p>
              <Link href={shellHref('/eventos')} className={`${ui.btn} ${ui.btnOutline} ${ui.btnSm} ${styles.footerAction}`}>
                Ver programações
                <ArrowRight aria-hidden="true" />
              </Link>
              <div className={styles.footerContact}>
                {endereco && (
                  <span>
                    <MapPin aria-hidden="true" />
                    {endereco}
                  </span>
                )}
                {telefone && (
                  <a href={`tel:${onlyDigits(telefone)}`}>
                    <Phone aria-hidden="true" />
                    {telefone}
                  </a>
                )}
                {whatsappUrl && (
                  <a href={whatsappUrl} target="_blank" rel="noopener noreferrer">
                    <Phone aria-hidden="true" />
                    WhatsApp
                  </a>
                )}
              </div>
            </div>
          </div>

          <div className={styles.footerBottom}>
            <span>© {currentYear} {nomeIgreja}. Todos os direitos reservados.</span>
            <DeveloperMark />
            <span className={styles.footerBottomLinks}>
              <Link href={shellHref(slug ? '/' : '/sobre')}>{slug ? 'Início' : 'A Igreja'}</Link>
              <Link href={shellHref('/contato')}>Contato</Link>
              <Link href="/admin/login">Painel</Link>
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
