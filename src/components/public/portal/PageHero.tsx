import type { ReactNode } from 'react';
import ui from '@/components/public/portal/portal-ui.module.css';

interface PageHeroProps {
  crumbs: string[];
  title: ReactNode;
  sub?: string;
}

export default function PageHero({ crumbs, title, sub }: PageHeroProps) {
  return (
    <div className={ui.pageHero}>
      <div className={`${ui.container} ${ui.pageHeroInner}`}>
        <nav className={ui.crumbs} aria-label="Você está aqui">
          {crumbs.map((item, index) => (
            <span key={`${item}-${index}`} className={ui.crumbItem}>
              {index > 0 && <span className={ui.crumbSep}>›</span>}
              {item}
            </span>
          ))}
        </nav>
        <h1 className={ui.pageTitle}>{title}</h1>
        {sub && <p className={ui.pageSub}>{sub}</p>}
      </div>
    </div>
  );
}
