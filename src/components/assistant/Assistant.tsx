'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Pause, Play, Send, Sparkles, X } from 'lucide-react';
import DeveloperMark from '@/components/developer/DeveloperMark';
import styles from './Assistant.module.css';
import {
  DEVELOPER_NAME,
  FALLBACK_VERSES,
  REFLECTIONS,
  buildAdminOverview,
  buildGreeting,
  buildModuleAnswer,
  buildPublicHelp,
  currentContextLabel,
  detectIntent,
  getGreeting,
  guideByKey,
  guideForPath,
  publicPageForPath,
  quickPrompts,
  type AssistAnswer,
  type AssistVideo,
  type AssistantMode,
  type DetectedIntent,
  type ModuleGuide,
} from './knowledge';

interface ChatMessage {
  id: number;
  role: 'bot' | 'user';
  text: string;
  cards?: AssistAnswer['cards'];
  links?: AssistAnswer['links'];
  guide?: ModuleGuide;
  video?: AssistVideo;
}

interface VersiculoResponse {
  versiculo: {
    referencia: string;
    versiculo: string;
    reflexao?: string | null;
  } | null;
}

interface ProgramacaoApi {
  id: string;
  data: string;
  horarioInicio: string;
  tipoCulto: string | null;
  tema: string | null;
  dirigente: string | null;
  pregador: string | null;
}

interface EventoApi {
  id: string;
  nome: string;
  tema: string | null;
  dataInicio: string | null;
  dataEvento: string | null;
  local: string | null;
}

interface PregacaoApi {
  id: string;
  titulo: string;
  tema: string | null;
  pregadorNome: string | null;
  data: string | null;
}

interface ProgramacaoResponse {
  programacao?: ProgramacaoApi[];
}

interface EventosResponse {
  eventos?: EventoApi[];
}

interface PregacoesResponse {
  pregacoes?: PregacaoApi[];
}

function pick<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function formatDate(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', weekday: 'short' });
}

function formatHorario(value?: string | null): string {
  if (!value) return '';
  if (value.includes('T')) {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) {
      return date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    }
  }
  return value.slice(0, 5);
}

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error('request-failed');
  return (await response.json()) as T;
}

function buildStaticAnswer(intent: DetectedIntent, mode: AssistantMode, pathname: string): AssistAnswer {
  switch (intent.kind) {
    case 'greeting':
      return {
        text: `${getGreeting()}! Eu sou o Levi. ${
          mode === 'admin'
            ? 'Diga o nome de um módulo, por exemplo Membros ou Financeiro, ou toque em "Ensine este módulo".'
            : 'Posso mostrar as programações, falar da igreja, do contato e trazer um versículo com reflexão.'
        }`,
      };
    case 'thanks':
      return { text: 'De nada! Fico feliz em ajudar. Se precisar, é só chamar.' };
    case 'bye':
      return { text: 'Até logo! Que Deus abençoe o seu dia e a sua caminhada.' };
    case 'dev':
      return {
        text: `Fui criado por ${DEVELOPER_NAME}, desenvolvedor do sistema IADMP. Ele assinou o portal, o painel e este assistente. A marca ML identifica o trabalho dele.`,
      };
    case 'reflection':
      return { text: pick(REFLECTIONS), links: [{ label: 'Ver pregações', href: '/pregacoes' }] };
    case 'sobre':
      return {
        text: publicPageForPath('/sobre')?.resumo || 'A página A Igreja apresenta a nossa história e identidade.',
        links: [{ label: 'A Igreja', href: '/sobre' }],
      };
    case 'galeria':
      return {
        text: 'A Galeria reúne fotos e momentos especiais da vida da igreja.',
        links: [{ label: 'Abrir Galeria', href: '/galeria' }],
      };
    case 'lideranca':
      return {
        text: 'A página de Liderança apresenta os pastores, líderes e responsáveis pelos ministérios.',
        links: [{ label: 'Ver Liderança', href: '/lideranca' }],
      };
    case 'contato':
      return {
        text: 'Você fala com a igreja pela página de Contato, que reúne endereço, telefone, WhatsApp e formulário.',
        links: [{ label: 'Abrir Contato', href: '/contato' }],
      };
    case 'help':
      return mode === 'admin' ? buildAdminOverview() : buildPublicHelp();
    case 'admin-overview':
      return buildAdminOverview();
    case 'admin-module': {
      const guide = intent.guideKey ? guideByKey(intent.guideKey) : null;
      return guide ? buildModuleAnswer(guide) : buildAdminOverview();
    }
    case 'admin-current': {
      const guide = guideForPath(pathname);
      return guide ? buildModuleAnswer(guide) : buildAdminOverview();
    }
    case 'fallback':
    default:
      return mode === 'admin'
        ? {
            text: 'Ainda não encontrei esse assunto. Posso te ensinar qualquer módulo do painel. Diga, por exemplo: "Membros", "Financeiro", "Publicações" ou "ensine este módulo".',
            links: [
              { label: 'Visão geral do painel', href: '/admin' },
              { label: 'Publicações', href: '/admin/publicacoes' },
            ],
          }
        : {
            text: 'Ainda não entendi. Eu posso mostrar as próximas programações, falar da liderança, do contato, da galeria e trazer um versículo com reflexão.',
            links: [
              { label: 'Programações', href: '/eventos' },
              { label: 'Contato', href: '/contato' },
            ],
          };
  }
}

function Mascot({ waving, talking, mini = false }: { waving?: boolean; talking?: boolean; mini?: boolean }) {
  return (
    <span
      className={`${styles.mascot} ${mini ? styles.mascotMini : ''} ${waving ? styles.waving : ''} ${
        talking ? styles.talking : ''
      }`}
    >
      <svg viewBox="0 0 120 148" className={styles.mascotSvg} aria-hidden="true" focusable="false">
        <ellipse className={styles.shadow} cx="60" cy="141" rx="27" ry="4.6" />
        <circle className={styles.aura} cx="60" cy="56" r="41" />

        <path className={styles.charSuit} d="M33 86 Q60 71 87 86 L92 137 Q60 146 28 137 Z" />
        <path className={styles.charShirt} d="M51 83 L60 105 L69 83 Q60 78 51 83 Z" />
        <path className={styles.charSuitLight} d="M51 83 L60 105 L47 88 Z" />
        <path className={styles.charSuitLight} d="M69 83 L60 105 L73 88 Z" />
        <path className={styles.charTie} d="M60 88 L64 94 L60 121 L56 94 Z" />
        <path className={styles.charTie} d="M60 83 L64.5 88 L60 93 L55.5 88 Z" />

        <rect className={styles.charSkinShadow} x="54" y="66" width="12" height="16" rx="5" />

        <g className={styles.head}>
          <circle className={styles.charSkin} cx="43" cy="52" r="3.6" />
          <circle className={styles.charSkin} cx="77" cy="52" r="3.6" />
          <ellipse className={styles.charSkin} cx="60" cy="50" rx="17" ry="19" />

          <path
            className={styles.charHair}
            d="M40 51 Q37 25 60 23 Q83 25 80 51 Q77 36 68 33 Q60 31 52 33 Q43 36 40 51 Z"
          />
          <rect className={styles.charHair} x="41" y="45" width="4" height="12" rx="2" />
          <rect className={styles.charHair} x="75" y="45" width="4" height="12" rx="2" />

          <path className={styles.charBrow} d="M49 44 q4 -3 9 0" />
          <path className={styles.charBrow} d="M62 44 q4 -3 9 0" />

          <g className={styles.eye}>
            <ellipse className={styles.charEyeWhite} cx="53" cy="51" rx="3.3" ry="3.8" />
            <ellipse className={styles.charEyeWhite} cx="67" cy="51" rx="3.3" ry="3.8" />
            <circle className={styles.charPupil} cx="53" cy="51.5" r="1.7" />
            <circle className={styles.charPupil} cx="67" cy="51.5" r="1.7" />
          </g>

          <path className={styles.charNose} d="M60 51 q-2 6 1 7" />

          <path className={`${styles.mouth} ${styles.charMouth}`} d="M54 61 Q60 67 66 61" />

          <circle className={styles.charCheek} cx="45" cy="58" r="2.6" />
          <circle className={styles.charCheek} cx="75" cy="58" r="2.6" />
        </g>

        <path className={styles.charArm} d="M35 90 q-10 15 -7 28" />
        <circle className={styles.charHand} cx="27" cy="121" r="4.6" />

        <g className={styles.armWave}>
          <path className={styles.charArm} d="M86 90 q10 -17 14 -30" />
          <circle className={styles.charHand} cx="101" cy="58" r="5" />
        </g>
      </svg>
    </span>
  );
}

const SIDEBAR_ROWS = [40, 58, 76, 94, 112];

function highlightRow(guideKey: string): number {
  let total = 0;
  for (let index = 0; index < guideKey.length; index += 1) total += guideKey.charCodeAt(index);
  return total % SIDEBAR_ROWS.length;
}

function LessonBoard({ guide }: { guide: ModuleGuide }) {
  const row = highlightRow(guide.key);
  const marks = guide.passos.slice(0, 4);
  const label = guide.label.length > 26 ? `${guide.label.slice(0, 25)}…` : guide.label;
  const spots = [
    { x: 51, y: SIDEBAR_ROWS[row] },
    { x: 150, y: 17 },
    { x: 259, y: 76 },
    { x: 283, y: 157.5 },
  ];

  return (
    <figure className={styles.board}>
      <svg
        viewBox="0 0 320 186"
        className={styles.boardSvg}
        role="img"
        aria-label={`Prévia visual do módulo ${guide.label}`}
      >
        <rect className={styles.boardFrame} x="1" y="1" width="318" height="184" rx="14" />
        <rect className={styles.boardSide} x="8" y="8" width="74" height="170" rx="10" />
        <circle className={styles.boardBrand} cx="20" cy="20" r="4" />
        <rect className={styles.boardLine} x="28" y="18" width="34" height="5" rx="2.5" />
        {SIDEBAR_ROWS.map((y, index) => (
          <g key={y}>
            {index === row && <rect className={styles.boardActive} x="14" y={y - 5} width="62" height="12" rx="4" />}
            <circle className={styles.boardDot} cx="20" cy={y} r="1.8" />
            <rect className={styles.boardLine} x="26" y={y - 2} width={30 + ((index * 7) % 16)} height="4" rx="2" />
          </g>
        ))}
        <rect className={styles.boardSide} x="88" y="8" width="224" height="18" rx="8" />
        <rect className={styles.boardSearch} x="96" y="12" width="96" height="10" rx="5" />
        <circle className={styles.boardDot} cx="292" cy="17" r="3" />
        <circle className={styles.boardDot} cx="302" cy="17" r="3" />
        <text className={styles.boardTitle} x="92" y="46">
          {label}
        </text>
        <rect className={styles.boardLine} x="92" y="51" width="120" height="4" rx="2" />
        {[92, 160, 228].map((x) => (
          <g key={x}>
            <rect className={styles.boardCard} x={x} y="61" width="62" height="32" rx="7" />
            <rect className={styles.boardLine} x={x + 8} y="69" width="24" height="4" rx="2" />
            <rect className={styles.boardAccent} x={x + 8} y="77" width="34" height="6" rx="3" />
          </g>
        ))}
        <rect className={styles.boardCard} x="92" y="100" width="218" height="71" rx="9" />
        <rect className={styles.boardActive} x="100" y="108" width="202" height="10" rx="4" />
        {[0, 1, 2, 3].map((index) => (
          <rect
            key={index}
            className={styles.boardLine}
            x="100"
            y={125 + index * 10}
            width={168 - index * 18}
            height="3.5"
            rx="1.75"
          />
        ))}
        <rect className={styles.boardAction} x="264" y="150" width="38" height="13" rx="6.5" />
        <rect className={styles.boardActionText} x="271" y="154.5" width="24" height="4" rx="2" />

        {marks.map((_, index) => {
          const spot = spots[index];
          return (
            <g key={index} className={styles.boardMark} style={{ animationDelay: `${index * 0.35}s` }}>
              <circle cx={spot.x} cy={spot.y} r="7.2" />
              <text x={spot.x} y={spot.y + 2.6}>
                {index + 1}
              </text>
            </g>
          );
        })}
      </svg>
      <figcaption className={styles.boardCaption}>
        Prévia visual · <strong>{guide.label}</strong>
      </figcaption>
    </figure>
  );
}

function TutorialPlayer({ guide, video }: { guide?: ModuleGuide; video?: AssistVideo }) {
  const steps = guide?.passos ?? [];
  const [playing, setPlaying] = useState(false);
  const [slide, setSlide] = useState(0);

  useEffect(() => {
    if (!playing || steps.length === 0) return;
    const timer = window.setInterval(() => {
      setSlide((current) => (current + 1) % steps.length);
    }, 2600);
    return () => window.clearInterval(timer);
  }, [playing, steps.length]);

  if (video?.src) {
    return (
      <div className={styles.videoBlock}>
        <video className={styles.videoEl} controls preload="metadata" src={video.src} />
        <span className={styles.videoLabel}>{video.title}</span>
      </div>
    );
  }

  if (steps.length === 0) return null;

  const current = steps[Math.min(slide, steps.length - 1)];
  const progress = ((slide + 1) / steps.length) * 100;

  return (
    <div className={`${styles.tutorial} ${playing ? styles.tutorialPlaying : ''}`}>
      <div className={styles.tutorialHead}>
        <button
          type="button"
          className={styles.playBtn}
          onClick={() => setPlaying((value) => !value)}
          aria-label={playing ? 'Pausar tutorial' : 'Assistir tutorial'}
        >
          {playing ? <Pause size={13} /> : <Play size={13} />}
        </button>
        <span className={styles.tutorialTitle}>{video?.title || `Tutorial: ${guide?.label || 'módulo'}`}</span>
        <span className={styles.tutorialMeta}>animado · {steps.length} passos</span>
      </div>

      <div className={styles.tutorialStage}>
        {playing ? (
          <div key={slide} className={styles.slide}>
            <span className={styles.slideNumber}>{slide + 1}</span>
            <p className={styles.slideText}>{current}</p>
            <span className={styles.slideBox} aria-hidden="true" />
            <span className={styles.slideCursor} aria-hidden="true" />
          </div>
        ) : (
          <button
            type="button"
            className={styles.tutorialPoster}
            onClick={() => setPlaying(true)}
            aria-label="Assistir tutorial animado"
          >
            <span className={styles.posterIcon}>
              <Play size={20} />
            </span>
            <strong>Assistir tutorial</strong>
            <small>
              {guide?.label} · {steps.length} passos
            </small>
          </button>
        )}
      </div>

      <div className={styles.tutorialBar} aria-hidden="true">
        <span style={{ width: `${progress}%` }} />
      </div>
      <div className={styles.tutorialDots} aria-hidden="true">
        {steps.map((_, index) => (
          <i key={index} className={index === slide ? styles.dotOn : undefined} />
        ))}
      </div>
    </div>
  );
}

export default function Assistant({ slug }: { slug?: string }) {
  const pathname = usePathname();
  const mode: AssistantMode = pathname.startsWith('/admin') ? 'admin' : 'public';
  const contextLabel = currentContextLabel(mode, pathname);

  const [open, setOpen] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [nudge, setNudge] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [thinking, setThinking] = useState(false);
  const [talking, setTalking] = useState(false);

  const idRef = useRef(0);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const lastPathRef = useRef(pathname);
  const busyRef = useRef(false);
  const talkTimerRef = useRef<number | null>(null);

  const nextId = useCallback(() => {
    idRef.current += 1;
    return idRef.current;
  }, []);

  const publicHref = useCallback(
    (path: string) => (slug ? `/igreja/${slug}${path === '/' ? '' : path}` : path),
    [slug]
  );

  const hrefFor = useCallback(
    (href: string) =>
      slug && href.startsWith('/') && !href.startsWith('/igreja') && !href.startsWith('/admin')
        ? publicHref(href)
        : href,
    [slug, publicHref]
  );

  const buildApiUrl = useCallback(
    (path: string) => (slug ? `${path}${path.includes('?') ? '&' : '?'}slug=${encodeURIComponent(slug)}` : path),
    [slug]
  );

  const makeGreeting = useCallback(
    (): ChatMessage => ({ id: nextId(), role: 'bot', ...buildGreeting(mode, pathname) }),
    [mode, pathname, nextId]
  );

  const pulseTalking = useCallback(() => {
    setTalking(true);
    if (talkTimerRef.current) window.clearTimeout(talkTimerRef.current);
    talkTimerRef.current = window.setTimeout(() => setTalking(false), 1500);
  }, []);

  const answerVerse = useCallback(async (): Promise<AssistAnswer> => {
    let data: VersiculoResponse | null = null;
    try {
      data = await getJson<VersiculoResponse>(buildApiUrl('/api/public/versiculo'));
    } catch {
      data = null;
    }

    const verse = data?.versiculo;
    if (verse) {
      return {
        text: `"${verse.versiculo}"\n\n${verse.referencia}\n\nReflexão: ${verse.reflexao || pick(REFLECTIONS)}`,
        links: [
          { label: 'Versículo do momento', href: publicHref('/') },
          { label: 'Pregações', href: publicHref('/pregacoes') },
        ],
      };
    }

    const fallback = pick(FALLBACK_VERSES);
    return {
      text: `"${fallback.versiculo}"\n\n${fallback.referencia}\n\nReflexão: ${fallback.reflexao}`,
      links: [{ label: 'Pregações', href: publicHref('/pregacoes') }],
    };
  }, [buildApiUrl, publicHref]);

  const answerProgramacao = useCallback(async (): Promise<AssistAnswer> => {
    let data: ProgramacaoResponse | null = null;
    try {
      data = await getJson<ProgramacaoResponse>(buildApiUrl('/api/public/programacao?limit=6'));
    } catch {
      data = null;
    }

    const list = data?.programacao ?? [];
    if (!list.length) {
      return {
        text: 'Não encontrei programações futuras publicadas agora. A agenda completa fica na página de Programações.',
        links: [{ label: 'Abrir Programações', href: publicHref('/eventos') }],
      };
    }

    return {
      text: list.length === 1 ? 'Encontrei esta programação para os próximos dias:' : 'Estas são as próximas programações:',
      cards: list.map((item) => ({
        title: item.tipoCulto || 'Programação',
        subtitle: item.tema || undefined,
        meta: [formatDate(item.data), formatHorario(item.horarioInicio), item.pregador || item.dirigente || '']
          .filter(Boolean)
          .join(' · '),
      })),
      links: [{ label: 'Ver agenda completa', href: publicHref('/eventos') }],
    };
  }, [buildApiUrl, publicHref]);

  const answerEventos = useCallback(async (): Promise<AssistAnswer> => {
    let data: EventosResponse | null = null;
    try {
      data = await getJson<EventosResponse>(buildApiUrl('/api/public/eventos?limit=6'));
    } catch {
      data = null;
    }

    const lista = data?.eventos ?? [];
    if (!lista.length) {
      return {
        text: 'No momento não há eventos publicados. Você pode conferir a agenda de programações.',
        links: [{ label: 'Abrir Programações', href: publicHref('/eventos') }],
      };
    }

    return {
      text: 'Estes são os próximos eventos publicados:',
      cards: lista.map((evento) => ({
        title: evento.nome,
        subtitle: evento.tema || undefined,
        meta: [formatDate(evento.dataEvento || evento.dataInicio), evento.local || ''].filter(Boolean).join(' · '),
      })),
      links: [{ label: 'Ver todos os eventos', href: publicHref('/eventos') }],
    };
  }, [buildApiUrl, publicHref]);

  const answerPregacoes = useCallback(async (): Promise<AssistAnswer> => {
    let data: PregacoesResponse | null = null;
    try {
      data = await getJson<PregacoesResponse>(buildApiUrl('/api/public/pregacoes?limit=5'));
    } catch {
      data = null;
    }

    const lista = data?.pregacoes ?? [];
    if (!lista.length) {
      return {
        text: 'Ainda não há pregações publicadas. Assim que forem publicadas, elas aparecem aqui.',
        links: [{ label: 'Abrir Pregações', href: publicHref('/pregacoes') }],
      };
    }

    return {
      text: 'Estas são as pregações mais recentes:',
      cards: lista.map((pregacao) => ({
        title: pregacao.titulo,
        subtitle: pregacao.tema || undefined,
        meta: [formatDate(pregacao.data), pregacao.pregadorNome || ''].filter(Boolean).join(' · '),
      })),
      links: [{ label: 'Ver todas as pregações', href: publicHref('/pregacoes') }],
    };
  }, [buildApiUrl, publicHref]);

  const runIntent = useCallback(
    async (intent: DetectedIntent): Promise<AssistAnswer> => {
      switch (intent.kind) {
        case 'verse':
          return answerVerse();
        case 'programacao':
          return answerProgramacao();
        case 'eventos':
          return answerEventos();
        case 'pregacoes':
          return answerPregacoes();
        default:
          return buildStaticAnswer(intent, mode, pathname);
      }
    },
    [answerVerse, answerProgramacao, answerEventos, answerPregacoes, mode, pathname]
  );

  const openPanel = useCallback(() => {
    setOpen(true);
    setNudge(false);
    setMessages((prev) => (prev.length ? prev : [makeGreeting()]));
  }, [makeGreeting]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => inputRef.current?.focus(), 220);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (open) return;
    const showTimer = window.setTimeout(() => setNudge(true), 5000);
    const hideTimer = window.setTimeout(() => setNudge(false), 12000);
    return () => {
      window.clearTimeout(showTimer);
      window.clearTimeout(hideTimer);
    };
  }, [open]);

  useEffect(() => {
    if (lastPathRef.current === pathname) return;
    lastPathRef.current = pathname;
    setMessages(open ? [makeGreeting()] : []);
    setInput('');
  }, [pathname, open, makeGreeting]);

  useEffect(() => {
    const element = listRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [messages, thinking, open]);

  useEffect(
    () => () => {
      if (talkTimerRef.current) window.clearTimeout(talkTimerRef.current);
    },
    []
  );

  const handleSend = async (raw?: string) => {
    const text = (raw ?? input).trim();
    if (!text || busyRef.current) return;

    busyRef.current = true;
    setInput('');
    setThinking(true);
    pulseTalking();
    setMessages((prev) => [...prev, { id: nextId(), role: 'user', text }]);

    const intent = detectIntent(text, mode, pathname);

    let answer: AssistAnswer;
    try {
      answer = await runIntent(intent);
    } catch {
      answer = buildStaticAnswer({ kind: 'fallback' }, mode, pathname);
    }

    await new Promise((resolve) => window.setTimeout(resolve, 320));

    setMessages((prev) => [...prev, { id: nextId(), role: 'bot', ...answer }]);
    setThinking(false);
    busyRef.current = false;
    pulseTalking();
  };

  if (pathname === '/admin/login' || pathname === '/login') return null;

  const prompts = quickPrompts(mode, pathname);
  const bubbleText = hovered
    ? mode === 'admin'
      ? 'Oi! Quero te ensinar este módulo com imagens e vídeo.'
      : 'Oi! Quer ver as próximas programações?'
    : mode === 'admin'
      ? 'Clique em mim para aprender um módulo.'
      : 'Clique em mim para conversar.';

  return (
    <div className={styles.root}>
      {open && (
        <section
          id="levi-panel"
          className={styles.panel}
          role="dialog"
          aria-label="Assistente Levi"
        >
          <header className={styles.panelHead}>
            <div className={styles.headId}>
              <span className={styles.headMascot}>
                <Mascot mini waving={hovered} talking={talking} />
              </span>
              <span className={styles.headTxt}>
                <strong>Levi</strong>
                <small>Assistente IADMP · {contextLabel}</small>
              </span>
            </div>
            <span className={`${styles.soundBars} ${talking ? styles.soundOn : ''}`} aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <button type="button" className={styles.closeBtn} onClick={() => setOpen(false)} aria-label="Fechar assistente">
              <X size={16} />
            </button>
          </header>

          <div className={styles.messages} ref={listRef} aria-live="polite">
            {messages.map((message) => (
              <div key={message.id} className={`${styles.msg} ${message.role === 'user' ? styles.msgUser : styles.msgBot}`}>
                {message.role === 'bot' && (
                  <span className={styles.msgAvatar} aria-hidden="true">
                    <Sparkles size={13} />
                  </span>
                )}
                <div className={styles.msgBody}>
                  <p className={styles.msgText}>{message.text}</p>
                  {message.guide && <LessonBoard guide={message.guide} />}
                  {(message.guide || message.video?.src) && (
                    <TutorialPlayer guide={message.guide} video={message.video} />
                  )}
                  {message.cards && message.cards.length > 0 && (
                    <ul className={styles.cards}>
                      {message.cards.map((card, index) => (
                        <li key={`${message.id}-${index}`} className={styles.card}>
                          <strong>{card.title}</strong>
                          {card.subtitle && <span>{card.subtitle}</span>}
                          {card.meta && <small>{card.meta}</small>}
                        </li>
                      ))}
                    </ul>
                  )}
                  {message.links && message.links.length > 0 && (
                    <div className={styles.msgLinks}>
                      {message.links.map((link) => (
                        <Link
                          key={`${link.href}-${link.label}`}
                          href={hrefFor(link.href)}
                          className={styles.msgLink}
                          onClick={() => setOpen(false)}
                        >
                          {link.label}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}

            {thinking && (
              <div className={`${styles.msg} ${styles.msgBot}`}>
                <span className={styles.msgAvatar} aria-hidden="true">
                  <Sparkles size={13} />
                </span>
                <div className={styles.typing} aria-label="Levi está pensando">
                  <i />
                  <i />
                  <i />
                </div>
              </div>
            )}
          </div>

          <div className={styles.chips}>
            {prompts.map((prompt) => (
              <button
                key={prompt}
                type="button"
                className={styles.chip}
                onClick={() => handleSend(prompt)}
                disabled={thinking}
              >
                {prompt}
              </button>
            ))}
          </div>

          <form
            className={styles.composer}
            onSubmit={(event) => {
              event.preventDefault();
              handleSend();
            }}
          >
            <input
              ref={inputRef}
              className={styles.input}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Pergunte alguma coisa..."
              aria-label="Mensagem para o Levi"
            />
            <button type="submit" className={styles.sendBtn} disabled={thinking || !input.trim()} aria-label="Enviar mensagem">
              <Send size={16} />
            </button>
          </form>

          <footer className={styles.panelFoot}>
            <DeveloperMark compact />
          </footer>
        </section>
      )}

      <div className={styles.dock}>
        {!open && (hovered || nudge) && (
          <div className={styles.bubble} role="status">
            {bubbleText}
          </div>
        )}

        <button
          type="button"
          className={styles.launcher}
          onClick={() => (open ? setOpen(false) : openPanel())}
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
          onFocus={() => setHovered(true)}
          onBlur={() => setHovered(false)}
          aria-label={open ? 'Fechar assistente Levi' : 'Abrir assistente Levi'}
          aria-expanded={open}
          aria-controls="levi-panel"
        >
          {open ? (
            <span className={styles.launcherClose}>
              <X size={22} />
            </span>
          ) : (
            <Mascot waving={hovered} talking={talking} />
          )}
          {!open && <span className={styles.onlineDot} aria-hidden="true" />}
        </button>
      </div>
    </div>
  );
}
