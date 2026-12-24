'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Bell, ChevronDown, ChevronRight, Menu, X, Building2, Sun, Moon, Search, Compass,
} from 'lucide-react';
import { useState, useEffect } from 'react';
import { signOut, useSession } from 'next-auth/react';
import { useToast } from '@/components/ui/Toast';
import { useTheme } from '@/components/theme/ThemeProvider';
import DeveloperMark from '@/components/developer/DeveloperMark';
import OnboardingTour from '@/components/admin/OnboardingTour';
import { TOUR_EVENT } from '@/lib/tour';
import {
  grupos, roleLabels, searchEntries, quickEntries, type NavItem,
} from '@/app/admin/admin-nav';
import {
  normalizar, iniciais, abreviarRole, formatarContagem, baseDoPath,
  persistirCongregacaoAtiva, tituloDaPagina, grupoDaPagina,
} from '@/app/admin/admin-nav-utils';
import styles from './admin.module.css';


interface Organizacao {
  id: string;
  nome: string;
  organizacaoId?: string;
  organizacao?: { nome: string };
}

interface Counts {
  membros: number;
  eventos: number;
  avisos: number;
  tarefas: number;
}

interface ChamadoResumo {
  id: string;
  titulo: string;
  tipo: string;
  status: string;
  prioridade: string;
  createdAt: string;
}

const CHAMADO_TIPO_LABEL: Record<string, string> = {
  BUG: 'Bug',
  MELHORIA: 'Melhoria',
  SUGESTAO: 'Sugestão',
  TAREFA: 'Tarefa',
};

const CHAMADO_STATUS_LABEL: Record<string, string> = {
  BACKLOG: 'Backlog',
  A_FAZER: 'A fazer',
  EM_ANDAMENTO: 'Em andamento',
  REVISAO: 'Revisão',
  CONCLUIDO: 'Concluído',
};


export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { confirm } = useToast();
  const { tema, toggleTheme } = useTheme();
  const { data: session, status: sessionStatus } = useSession();
  const [subOpenOverride, setSubOpenOverride] = useState<Record<string, boolean>>({});
  const [mobileOpen, setMobileOpen] = useState(false);
  const [orgs, setOrgs] = useState<Organizacao[]>([]);
  const [currentOrgId, setCurrentOrgId] = useState<string>('');
  const [orgModalOpen, setOrgModalOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [counts, setCounts] = useState<Counts>({ membros: 0, eventos: 0, avisos: 0, tarefas: 0 });
  const [chamados, setChamados] = useState<ChamadoResumo[]>([]);
  const [menuAccess, setMenuAccess] = useState({ batismos: false, aniversariantes: false });

  useEffect(() => {
    if (pathname === '/admin/login') return;
    if (sessionStatus !== 'authenticated') return;
    const controller = new AbortController();

    fetch('/api/acessos/painel', { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setMenuAccess({ batismos: !!d.batismos, aniversariantes: !!d.aniversariantes }))
      .catch(() => {});

    fetch('/api/organizacoes', { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => {
        const list = Array.isArray(d) ? d : d?.organizacoes || [];
        setOrgs(list);
        const stored = localStorage.getItem('iadmp-current-congregacao');
        const valida = !!stored && list.some((o: Organizacao) => o.id === stored);
        if (session?.user?.role === 'SUPER_ADMIN') {
          const initialOrg = valida ? (stored as string) : '';
          setCurrentOrgId(initialOrg);
          if (initialOrg) {
            localStorage.setItem('iadmp-current-congregacao', initialOrg);
            persistirCongregacaoAtiva(initialOrg);
          } else {
            localStorage.removeItem('iadmp-current-congregacao');
            persistirCongregacaoAtiva('');
          }
        } else if (list.length > 0) {
          const initialOrg = valida ? (stored as string) : list[0].id;
          setCurrentOrgId(initialOrg);
          localStorage.setItem('iadmp-current-congregacao', initialOrg);
        }
      })
      .catch(() => {});

    const activeCongregacao = session?.user?.role === 'SUPER_ADMIN'
      ? localStorage.getItem('iadmp-current-congregacao') || ''
      : '';
    fetch(`/api/dashboard${activeCongregacao ? `?congregacaoId=${encodeURIComponent(activeCongregacao)}` : ''}`, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        setCounts({
          membros: Number(d.totalMembros) || 0,
          eventos: Number(d.eventosFuturos) || 0,
          avisos: Number(d.avisosAtivos) || 0,
          tarefas: 0,
        });
      })
      .catch(() => {});

    if (session?.user?.role === 'SUPER_ADMIN') {
      fetch('/api/tarefas?contagem=1', { signal: controller.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!d) return;
          setCounts((prev) => ({ ...prev, tarefas: Number(d.abertas) || 0 }));
          setChamados(Array.isArray(d.itens) ? d.itens : []);
        })
        .catch(() => {});
    }

    return () => controller.abort();
  }, [pathname, sessionStatus, session?.user?.role]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSearchOpen(false);
        setNotificationsOpen(false);
        setOrgModalOpen(false);
        setMobileOpen(false);
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearchOpen((aberto) => !aberto);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  if (pathname === '/admin/login') {
    return <>{children}</>;
  }

  const isActive = (path: string) => {
    const base = baseDoPath(path);
    if (base === '/admin') return pathname === '/admin';
    return pathname === base || pathname.startsWith(`${base}/`);
  };

  const isParentActive = (path: string) => pathname === baseDoPath(path);
  const isGroupActive = (item: NavItem) =>
    item.sub ? item.sub.some((sub) => isActive(sub.path)) : isActive(item.path);

  const handleOrgChange = (orgId: string) => {
    setCurrentOrgId(orgId);
    if (orgId) localStorage.setItem('iadmp-current-congregacao', orgId);
    else localStorage.removeItem('iadmp-current-congregacao');
    persistirCongregacaoAtiva(orgId);
    setOrgModalOpen(false);
    window.location.reload();
  };

  const handleLogout = () => {
    confirm(
      'Deseja encerrar a sessão e sair do painel?',
      () => {
        signOut({ callbackUrl: '/admin/login' });
      },
      { title: 'Sair do painel' }
    );
  };

  const currentOrg = (orgs.find((o) => o.id === currentOrgId) || session?.user?.congregacao) as Organizacao | undefined;
  const userNome = session?.user?.name || 'Usuário';
  const userRole = session?.user?.role || 'MEMBER';
  const isMaster = userRole === 'SUPER_ADMIN';
  const roleLabel = roleLabels[userRole] || userRole;
  const primeiroNome = userNome.split(/\s+/)[0] || 'Usuário';
  const paginaTitulo = tituloDaPagina(pathname);
  const grupoTitulo = grupoDaPagina(pathname);

  const termo = normalizar(searchQuery.trim());
  const resultados = (termo
    ? [...searchEntries, ...quickEntries].filter(
        (item) =>
          !item.somenteMaster &&
          (normalizar(item.name).includes(termo) || normalizar(item.group).includes(termo))
      )
    : [...quickEntries, ...searchEntries].filter((item) => !item.somenteMaster)
  ).slice(0, 18);

  const gruposResultado = resultados.reduce<Record<string, typeof resultados>>((acc, item) => {
    (acc[item.group] = acc[item.group] || []).push(item);
    return acc;
  }, {});

  const abrirNotificacoes = () => {
    setNotificationsOpen(true);
    if (session?.user?.role !== 'SUPER_ADMIN') return;
    fetch('/api/tarefas?contagem=1', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        setCounts((prev) => ({ ...prev, tarefas: Number(d.abertas) || 0 }));
        setChamados(Array.isArray(d.itens) ? d.itens : []);
      })
      .catch(() => {});
  };

  return (
    <div className={styles.adminWrap}>
      <div
        className={`${styles.overlay} ${mobileOpen ? styles.overlayShow : ''}`}
        onClick={() => setMobileOpen(false)}
      />

      <aside className={`${styles.sidebar} ${mobileOpen ? styles.sidebarOpen : ''}`} data-tour="sidebar">
        <div className={styles.sideTop}>
          <Link href="/admin" className={`${styles.brand} ${styles.sideBrand}`}>
            <span className={styles.brandMark}>IA</span>
            <span className={styles.brandName}>
              IAD<span>MP</span>
              <small className={styles.brandSub}>Painel administrativo</small>
            </span>
          </Link>
          <button type="button" className={styles.orgSwitch} onClick={() => isMaster && setOrgModalOpen(true)} aria-haspopup={isMaster ? 'dialog' : undefined}>
            <span className={styles.orgAvatar}>{isMaster && !currentOrgId ? 'IA' : iniciais(currentOrg?.nome || 'IADMP')}</span>
            <span className={styles.orgTxt}>
              <strong>{isMaster && !currentOrgId ? 'Todas as congregações' : currentOrg?.nome || 'IADMP — Sede'}</strong>
              <small>{isMaster ? (currentOrgId ? currentOrg?.organizacao?.nome || 'Congregação selecionada' : 'Acesso total ao sistema') : 'Sua congregação'}</small>
            </span>
            {isMaster && <ChevronDown size={14} className={styles.orgChev} />}
          </button>
        </div>

        <nav className={styles.sideNav}>
          {grupos.map((grupo) => (
            <div key={grupo.label} className={styles.sideGroup}>
              <div className={styles.sideLabel}>{grupo.label}</div>
              {grupo.itens.map((item) => {
                if (item.somenteMaster && !isMaster) return null;
                if (item.path === '/admin/batismos' && !menuAccess.batismos) return null;
                if (item.path === '/admin/aniversariantes' && !menuAccess.aniversariantes) return null;
                const Icon = item.icon;
                const ativo = item.sub ? isParentActive(item.path) : isActive(item.path);
                const contemAtivo = isGroupActive(item);
                if (item.sub) {
                  const aberto = subOpenOverride[item.path] ?? pathname.startsWith(item.path);
                  return (
                    <div key={item.path}>
                      <button
                        type="button"
                        className={`${styles.sideItem} ${ativo ? styles.sideItemActive : ''} ${aberto ? styles.sideItemOpen : ''}`}
                        onClick={() => setSubOpenOverride((prev) => ({ ...prev, [item.path]: !aberto }))}
                        aria-expanded={aberto}
                      >
                        <Icon className={styles.sideIcon} />
                        <span className={styles.sideGrow}>{item.name}</span>
                        <ChevronRight className={`${styles.chev} ${aberto ? styles.chevOpen : ''}`} />
                      </button>
                      {aberto && (
                        <div className={styles.subList}>
                          {item.sub.map((sub) => {
                            const SubIcon = sub.icon;
                            const subAtivo = isActive(sub.path);
                            return (
                              <Link
                                key={sub.path}
                                href={sub.path}
                                className={`${styles.sideItem} ${styles.subItem} ${subAtivo ? styles.subItemActive : ''}`}
                                onClick={() => setMobileOpen(false)}
                              >
                                <SubIcon className={styles.sideIcon} />
                                <span className={styles.sideGrow}>{sub.name}</span>
                              </Link>
                            );
                          })}
                        </div>
                      )}
                      {!aberto && contemAtivo && <span className={styles.activeHint} />}
                    </div>
                  );
                }
                const badge = item.countKey ? counts[item.countKey] : null;
                return (
                  <Link
                    key={item.path}
                    href={item.path}
                    className={`${styles.sideItem} ${ativo ? styles.sideItemActive : ''}`}
                    onClick={() => setMobileOpen(false)}
                    data-tour={item.path === '/admin/publicacoes' ? 'publicacoes' : undefined}
                  >
                    <Icon className={styles.sideIcon} />
                    <span className={styles.sideGrow}>{item.name}</span>
                    {badge !== null && badge > 0 && <span className={styles.count}>{formatarContagem(badge)}</span>}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div className={styles.sideFoot}>
          <div className={styles.sideUser}>
            <span className={styles.avatar}>{iniciais(userNome)}</span>
            <span className={styles.userTxt}>
              <strong>{userNome}</strong>
              <small>{roleLabel}</small>
            </span>
            <span className={styles.roleBadge}>{abreviarRole(userRole)}</span>
          </div>
          <div className={styles.sideFootRow}>
            <Link href="/" className={styles.footBtn}>
              Ver site
            </Link>
            <button type="button" className={styles.footBtn} onClick={handleLogout}>
              Sair
            </button>
          </div>
          <div className={styles.sideDev}>
            <DeveloperMark compact />
          </div>
        </div>
      </aside>

      <div className={styles.adminMain}>
        <header className={styles.adminTop}>
          <button
            type="button"
            className={`${styles.topIcon} ${styles.sideToggle}`}
            onClick={() => setMobileOpen((aberto) => !aberto)}
            aria-label="Abrir menu"
          >
            {mobileOpen ? <X size={16} /> : <Menu size={16} />}
          </button>

          <div className={styles.crumbs}>
            <span>Painel</span>
            <ChevronRight size={11} className={styles.crumbSep} />
            {grupoTitulo && (
              <>
                <span>{grupoTitulo}</span>
                <ChevronRight size={11} className={styles.crumbSep} />
              </>
            )}
            <span className={styles.crumbCurrent}>{paginaTitulo}</span>
          </div>

          <div className={styles.adminSearch} data-tour="search">
            <Search size={15} className={styles.searchIco} />
            <input
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              onFocus={() => setSearchOpen(true)}
              onClick={() => setSearchOpen(true)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  setSearchOpen(true);
                }
              }}
              placeholder="Buscar telas e ações..."
              aria-label="Busca global"
            />
          </div>

          <div className={styles.topActions} data-tour="actions">
            <button
              type="button"
              className={styles.topIcon}
              onClick={() => window.dispatchEvent(new Event(TOUR_EVENT))}
              aria-label="Fazer o tour do painel"
              title="Tour do painel"
            >
              <Compass size={16} />
            </button>
            <button
              type="button"
              className={styles.topIcon}
              onClick={abrirNotificacoes}
              aria-label="Notificações"
            >
              {(counts.avisos > 0 || counts.tarefas > 0) && <span className={styles.ping} />}
              <Bell size={16} />
            </button>
            <button
              type="button"
              className={styles.topIcon}
              onClick={toggleTheme}
              aria-label="Alternar tema"
            >
              {tema === 'light' ? <Moon size={16} /> : <Sun size={16} />}
            </button>
            <Link href="/admin/configuracoes" className={styles.topUser}>
              <span className={`${styles.avatar} ${styles.avatarSm}`}>{iniciais(userNome)}</span>
              <span className={styles.topUserTxt}>
                <strong>{primeiroNome}</strong>
                <small>{roleLabel}</small>
              </span>
            </Link>
          </div>
        </header>

        <main className={styles.adminContent}>{children}</main>
      </div>

      {searchOpen && (
        <div className={styles.modalBackdrop} onClick={() => setSearchOpen(false)}>
          <div className={`${styles.modal} ${styles.modalWide}`} onClick={(event) => event.stopPropagation()}>
            <div className={styles.modalHead}>
              <div>
                <h3 className={styles.modalTitle}>Busca global</h3>
                <p className={styles.modalSub}>Telas, módulos e ações do painel</p>
              </div>
              <button type="button" className={styles.modalX} onClick={() => setSearchOpen(false)} aria-label="Fechar">
                <X size={16} />
              </button>
            </div>
            <div className={styles.modalBody}>
              <input
                autoFocus
                className={styles.modalInput}
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Digite para buscar..."
              />
              <div className={styles.searchResults}>
                {Object.entries(gruposResultado).length === 0 ? (
                  <div className={styles.searchEmpty}>
                    <Search size={28} />
                    <p>Nenhum resultado{searchQuery ? ` para "${searchQuery}"` : ''}.</p>
                  </div>
                ) : (
                  Object.entries(gruposResultado).map(([grupo, itens]) => (
                    <div key={grupo}>
                      <div className={styles.searchGroup}>{grupo}</div>
                      {itens.map((item) => {
                        const Icon = item.icon;
                        return (
                          <button
                            key={`${grupo}-${item.path}-${item.name}`}
                            type="button"
                            className={styles.searchItem}
                            onClick={() => {
                              setSearchOpen(false);
                              setSearchQuery('');
                              router.push(item.path);
                            }}
                          >
                            <span className={styles.searchItemIcon}>
                              <Icon size={16} />
                            </span>
                            <span className={styles.searchItemTxt}>
                              <strong>{item.name}</strong>
                              <small>{item.path}</small>
                            </span>
                            <ChevronRight size={14} />
                          </button>
                        );
                      })}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {notificationsOpen && (
        <div className={styles.modalBackdrop} onClick={() => setNotificationsOpen(false)}>
          <div className={styles.modal} onClick={(event) => event.stopPropagation()}>
            <div className={styles.modalHead}>
              <div>
                <h3 className={styles.modalTitle}>Notificações</h3>
                <p className={styles.modalSub}>
                  {isMaster
                    ? `${counts.tarefas} chamado(s) aberto(s)${counts.avisos > 0 ? ` · ${counts.avisos} aviso(s) ativo(s)` : ''}`
                    : counts.avisos > 0
                      ? `${counts.avisos} aviso(s) ativo(s)`
                      : 'Nenhum aviso ativo'}
                </p>
              </div>
              <button
                type="button"
                className={styles.modalX}
                onClick={() => setNotificationsOpen(false)}
                aria-label="Fechar"
              >
                <X size={16} />
              </button>
            </div>
            <div className={styles.modalBody}>
              {isMaster && (
                <section className={styles.notifSection}>
                  <div className={styles.notifSectionHead}>
                    <strong>Assuntos dos chamados</strong>
                    <span>{counts.tarefas} aberto(s)</span>
                  </div>
                  {chamados.length === 0 ? (
                    <p className={styles.notifEmptyLine}>Nenhum chamado aberto no momento.</p>
                  ) : (
                    <ul className={styles.notifList}>
                      {chamados.map((chamado) => (
                        <li key={chamado.id}>
                          <Link
                            href="/admin/tarefas"
                            className={styles.notifItem}
                            onClick={() => setNotificationsOpen(false)}
                          >
                            <span className={styles.notifItemTitle}>{chamado.titulo}</span>
                            <span className={styles.notifItemMeta}>
                              {CHAMADO_TIPO_LABEL[chamado.tipo] || chamado.tipo}
                              {' · '}
                              {CHAMADO_STATUS_LABEL[chamado.status] || chamado.status}
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              )}
              <div className={styles.notifEmpty}>
                <Bell size={30} />
                <strong>Central de avisos</strong>
                <p>
                  O sistema ainda não possui notificações individuais. Acompanhe os avisos ativos da igreja.
                </p>
              </div>
            </div>
            <div className={styles.modalFoot}>
              {isMaster && (
                <Link href="/admin/tarefas" className={styles.modalGhost} onClick={() => setNotificationsOpen(false)}>
                  Ver tarefas
                </Link>
              )}
              <Link href="/admin/avisos" className={styles.modalGhost} onClick={() => setNotificationsOpen(false)}>
                Ver avisos
              </Link>
              <button type="button" className={styles.modalPrimary} onClick={() => setNotificationsOpen(false)}>
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {orgModalOpen && isMaster && (
        <div className={styles.modalBackdrop} onClick={() => setOrgModalOpen(false)}>
          <div className={`${styles.modal} ${styles.modalWide}`} onClick={(event) => event.stopPropagation()}>
            <div className={styles.modalHead}>
              <div>
            <h3 className={styles.modalTitle}>Trocar congregação</h3>
                <p className={styles.modalSub}>Selecione uma congregação para gerenciar ou mantenha o acesso a todas</p>
              </div>
              <button type="button" className={styles.modalX} onClick={() => setOrgModalOpen(false)} aria-label="Fechar">
                <X size={16} />
              </button>
            </div>
            <div className={`${styles.modalBody} ${styles.orgList}`}>
              <button
                type="button"
                className={`${styles.orgOption} ${!currentOrgId ? styles.orgOptionActive : ''}`}
                onClick={() => handleOrgChange('')}
              >
                <span className={styles.orgOptionAvatar}>IA</span>
                <span className={styles.orgOptionTxt}>
                  <strong>Todas as congregações</strong>
                  <small>Acesso total: membros, eventos, financeiro e usuários</small>
                </span>
                {!currentOrgId && <span className={styles.orgBadge}>Ativa</span>}
              </button>
              {orgs.length === 0 ? (
                <div className={styles.searchEmpty}>
                  <Building2 size={28} />
                  <p>Nenhuma congregação disponível.</p>
                </div>
              ) : (
                orgs.map((org) => (
                  <button
                    key={org.id}
                    type="button"
                    className={`${styles.orgOption} ${currentOrgId === org.id ? styles.orgOptionActive : ''}`}
                    onClick={() => handleOrgChange(org.id)}
                  >
                    <span className={styles.orgOptionAvatar}>{iniciais(org.nome)}</span>
                    <span className={styles.orgOptionTxt}>
                      <strong>{org.nome}</strong>
                      <small>{org.organizacao?.nome || 'Congregação'}</small>
                    </span>
                    {currentOrgId === org.id && <span className={styles.orgBadge}>Ativa</span>}
                  </button>
                ))
              )}
            </div>
            <div className={styles.modalFoot}>
              <Link href="/admin/organizacoes" className={styles.modalGhost} onClick={() => setOrgModalOpen(false)}>
                Gerenciar congregações
              </Link>
              <button type="button" className={styles.modalPrimary} onClick={() => setOrgModalOpen(false)}>
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      <OnboardingTour />
    </div>
  );
}
