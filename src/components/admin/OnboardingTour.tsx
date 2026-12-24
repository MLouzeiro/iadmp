'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { ArrowLeft, ArrowRight, Check, Compass, X } from 'lucide-react';
import { TOUR_EVENT } from '@/lib/tour';
import styles from './OnboardingTour.module.css';

type Placement = 'right' | 'left' | 'bottom' | 'top' | 'center';

interface TourStep {
  id: string;
  target?: string;
  placement?: Placement;
  title: string;
  body: string;
  bullets?: string[];
  action?: { label: string; href: string };
}

interface TargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

const TOUR_VERSION = 'v1';

const STEPS: TourStep[] = [
  {
    id: 'welcome',
    placement: 'center',
    title: 'Bem-vindo ao painel!',
    body:
      'Este é o painel administrativo da IADMP. Em poucos passos você aprende a navegar pelo sistema e a criar suas publicações. Você pode refazer este tour quando quiser.',
  },
  {
    id: 'sidebar',
    target: '[data-tour="sidebar"]',
    placement: 'right',
    title: 'Menu por áreas',
    body:
      'O menu organiza o sistema em Visão, Pessoas, Operação e Comunicação. Toque em um grupo para abrir as telas e em um item para acessar o módulo.',
  },
  {
    id: 'publicacoes',
    target: '[data-tour="publicacoes"]',
    placement: 'right',
    title: 'Suas publicações ficam aqui',
    body:
      'Em Publicações você cria o conteúdo uma única vez e envia para uma ou mais congregações, controlando o que já foi publicado em cada destino.',
  },
  {
    id: 'como-publicar',
    placement: 'center',
    title: 'Como fazer uma publicação',
    body: 'Siga o fluxo abaixo para publicar um conteúdo no site:',
    bullets: [
      'Clique em "Nova Publicação".',
      'Preencha título, conteúdo e o tipo (Aviso, Evento, Comunicado ou Artigo).',
      'Selecione as congregações de destino.',
      'Salve e abra os Detalhes para clicar em Publicar.',
    ],
    action: { label: 'Abrir Publicações', href: '/admin/publicacoes' },
  },
  {
    id: 'busca',
    target: '[data-tour="search"]',
    placement: 'bottom',
    title: 'Busca global (Ctrl + K)',
    body: 'Encontre qualquer tela ou ação do painel sem precisar decorar caminhos. Digite o nome do módulo e pressione Enter.',
  },
  {
    id: 'acoes',
    target: '[data-tour="actions"]',
    placement: 'bottom',
    title: 'Avisos e preferências',
    body:
      'No topo você acompanha notificações, alterna entre tema claro e escuro e abre o seu perfil. O botão Tour, ao lado, reabre este guia sempre que precisar.',
  },
  {
    id: 'fim',
    placement: 'center',
    title: 'Tudo pronto!',
    body:
      'Você concluiu o tour. Para rever, clique no botão Tour no topo do painel ou peça ao Levi, o assistente, para te guiar novamente. Bom trabalho!',
  },
];

function storageKeyFor(userId?: string | null) {
  return `iadmp-tour-${TOUR_VERSION}:${userId || 'anon'}`;
}

export default function OnboardingTour() {
  const pathname = usePathname();
  const { data: session, status } = useSession();
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<TargetRect | null>(null);
  const [cardSize, setCardSize] = useState({ width: 360, height: 220 });

  const cardRef = useRef<HTMLDivElement>(null);
  const steps = useMemo(() => STEPS, []);
  const step = steps[index];

  const userName = session?.user?.name?.trim().split(/\s+/)[0];
  const storageKey = useMemo(() => storageKeyFor(session?.user?.id), [session?.user?.id]);

  const markSeen = useCallback(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(storageKey, 'done');
    } catch {
      /* ignora navegadores com storage bloqueado */
    }
  }, [storageKey]);

  const start = useCallback(() => {
    setIndex(0);
    setOpen(true);
    markSeen();
  }, [markSeen]);

  const finish = useCallback(() => {
    setOpen(false);
    markSeen();
  }, [markSeen]);

  const goTo = useCallback(
    (next: number) => {
      const value = Math.max(0, Math.min(next, steps.length - 1));
      setIndex(value);
    },
    [steps.length]
  );

  useEffect(() => {
    const handler = () => start();
    window.addEventListener(TOUR_EVENT, handler);
    return () => window.removeEventListener(TOUR_EVENT, handler);
  }, [start]);

  useEffect(() => {
    if (pathname === '/admin/login') return;
    if (status !== 'authenticated') return;

    let alreadySeen = false;
    try {
      alreadySeen = window.localStorage.getItem(storageKey) === 'done';
    } catch {
      alreadySeen = false;
    }
    if (alreadySeen) return;

    const timer = window.setTimeout(() => {
      let seenNow = false;
      try {
        seenNow = window.localStorage.getItem(storageKey) === 'done';
      } catch {
        seenNow = false;
      }
      if (!seenNow) start();
    }, 1200);

    return () => window.clearTimeout(timer);
  }, [status, storageKey, pathname, start]);

  const target = step?.target;

  const measure = useCallback(() => {
    if (!open || !target) {
      setRect(null);
      return;
    }
    const element = document.querySelector(target) as HTMLElement | null;
    if (!element) {
      setRect(null);
      return;
    }
    const box = element.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const offscreen =
      box.width === 0 ||
      box.height === 0 ||
      box.right <= 0 ||
      box.left >= viewportWidth ||
      box.bottom <= 0 ||
      box.top >= viewportHeight;
    setRect(
      offscreen
        ? null
        : { top: box.top, left: box.left, width: box.width, height: box.height }
    );
  }, [open, target]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(measure, 60);
    return () => window.clearTimeout(timer);
  }, [open, index, measure]);

  useEffect(() => {
    if (!open) return;
    const onResize = () => measure();
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onResize, true);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onResize, true);
    };
  }, [open, measure]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        finish();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        if (index >= steps.length - 1) finish();
        else goTo(index + 1);
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        goTo(index - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, index, steps.length, goTo, finish]);

  useLayoutEffect(() => {
    if (!open) return;
    const element = cardRef.current;
    if (!element) return;
    const width = element.offsetWidth;
    const height = element.offsetHeight;
    setCardSize((current) =>
      current.width === width && current.height === height ? current : { width, height }
    );
  }, [open, index, rect]);

  if (!open || !step) return null;

  const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 1024;
  const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 768;
  const margin = 16;
  const cardWidth = Math.min(380, viewportWidth - margin * 2);
  const isLast = index === steps.length - 1;

  const cardStyle: React.CSSProperties = (() => {
    if (!rect) {
      return {
        top: '50%',
        left: '50%',
        width: cardWidth,
        transform: 'translate(-50%, -50%)',
      };
    }
    const placement = step.placement && step.placement !== 'center' ? step.placement : 'right';
    let top = rect.top;
    let left = rect.left;

    if (placement === 'right') {
      left = rect.left + rect.width + margin;
      top = rect.top + rect.height / 2 - cardSize.height / 2;
      if (left + cardWidth > viewportWidth - margin) {
        left = rect.left;
        top = rect.top + rect.height + margin;
      }
    } else if (placement === 'left') {
      left = rect.left - margin - cardWidth;
      top = rect.top + rect.height / 2 - cardSize.height / 2;
    } else if (placement === 'bottom') {
      left = rect.left + rect.width / 2 - cardWidth / 2;
      top = rect.top + rect.height + margin;
    } else {
      left = rect.left + rect.width / 2 - cardWidth / 2;
      top = rect.top - margin - cardSize.height;
    }

    left = Math.max(margin, Math.min(left, viewportWidth - cardWidth - margin));
    top = Math.max(margin, Math.min(top, viewportHeight - cardSize.height - margin));
    return { top, left, width: cardWidth };
  })();

  return (
    <div className={styles.root} role="presentation">
      <div className={`${styles.blocker} ${rect ? '' : styles.blockerSolid}`} />

      {rect && (
        <div
          className={styles.spotlight}
          style={{
            top: rect.top - 6,
            left: rect.left - 6,
            width: rect.width + 12,
            height: rect.height + 12,
          }}
          aria-hidden="true"
        />
      )}

      <div
        ref={cardRef}
        className={styles.card}
        style={cardStyle}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
      >
        <div className={styles.head}>
          <span className={styles.badge}>
            <Compass size={14} />
            {index === 0 && userName ? `Olá, ${userName}` : `Passo ${index + 1} de ${steps.length}`}
          </span>
          <button type="button" className={styles.close} onClick={finish} aria-label="Encerrar tour">
            <X size={16} />
          </button>
        </div>

        <h3 id="tour-title" className={styles.title}>
          {step.title}
        </h3>
        <p className={styles.body}>{step.body}</p>

        {step.bullets && (
          <ol className={styles.bullets}>
            {step.bullets.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ol>
        )}

        {step.action && (
          <Link href={step.action.href} className={styles.action} onClick={finish}>
            {step.action.label}
            <ArrowRight size={14} />
          </Link>
        )}

        <div className={styles.dots} aria-hidden="true">
          {steps.map((item, dotIndex) => (
            <span key={item.id} className={dotIndex === index ? styles.dotOn : styles.dot} />
          ))}
        </div>

        <div className={styles.foot}>
          <button type="button" className={styles.skip} onClick={finish}>
            {isLast ? 'Fechar' : 'Pular tour'}
          </button>
          <div className={styles.navBtns}>
            <button
              type="button"
              className={styles.prev}
              onClick={() => goTo(index - 1)}
              disabled={index === 0}
            >
              <ArrowLeft size={14} />
              Anterior
            </button>
            <button
              type="button"
              className={styles.next}
              onClick={() => (isLast ? finish() : goTo(index + 1))}
            >
              {isLast ? (
                <>
                  Concluir
                  <Check size={14} />
                </>
              ) : (
                <>
                  Próximo
                  <ArrowRight size={14} />
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
