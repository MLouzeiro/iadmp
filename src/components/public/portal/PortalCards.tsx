'use client';

import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  Camera,
  MapPin,
  Mic2,
  Phone,
  Play,
  UserRound,
} from 'lucide-react';
import { formatarDataCurta, separarDataHora, temHorarioDefinido } from '@/lib/datas';
import { resolveChurchLogo } from '@/lib/church-logo';
import type {
  AvisoPublico,
  CongregacaoPublica,
  EventoPublico,
  GaleriaItemPublico,
  LiderPublico,
  PregacaoPublica,
} from '@/components/public/portal/portal-types';
import ui from '@/components/public/portal/portal-ui.module.css';
import styles from '@/components/public/portal/PortalCards.module.css';

const STATUS_LABELS: Record<string, string> = {
  PLANEJADO: 'Em breve',
  AGENDADO: 'Confirmado',
  CONFIRMADO: 'Confirmado',
  EM_ANDAMENTO: 'Acontecendo',
  CONCLUIDO: 'Encerrado',
  ENCERRADO: 'Encerrado',
  CANCELADO: 'Cancelado',
  CANCELADA: 'Cancelada',
};

function getDateValue(value: string | null | undefined) {
  return value || null;
}

function getDateParts(value: string | null | undefined) {
  const data = getDateValue(value);
  if (!data) return { dia: '--', mes: '---', completo: '' };
  const { data: civil } = separarDataHora(data);
  const completa = formatarDataCurta(civil ? `${civil}T00:00:00.000Z` : data);
  const partes = completa.split(' ');
  return {
    dia: partes[0] || '--',
    mes: (partes[1] || '---').toUpperCase(),
    completo: completa,
  };
}

function getHora(value: string | null | undefined) {
  if (!value || !temHorarioDefinido(value)) return '';
  return separarDataHora(value).hora;
}

function getStatusLabel(status: string | null | undefined) {
  if (!status) return 'Programação';
  return STATUS_LABELS[status] || status.replaceAll('_', ' ').toLowerCase().replace(/^./, (letra) => letra.toUpperCase());
}

function getReferencia(pregacao: PregacaoPublica) {
  if (!pregacao.referenciaLivro) return '';
  const capitulo = pregacao.referenciaCapitulo ? ` ${pregacao.referenciaCapitulo}` : '';
  const versiculo = pregacao.referenciaVersIni
    ? `:${pregacao.referenciaVersIni}${pregacao.referenciaVersFim ? `-${pregacao.referenciaVersFim}` : ''}`
    : '';
  return `${pregacao.referenciaLivro}${capitulo}${versiculo}`;
}

function initials(nome: string) {
  return nome
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((parte) => parte[0]?.toUpperCase())
    .join('');
}

export function EventoCard({ evento }: { evento: EventoPublico }) {
  const data = evento.dataEvento || evento.dataInicio;
  const { dia, mes, completo } = getDateParts(data);
  const hora = getHora(data);
  const status = getStatusLabel(evento.status);
  const encerrado = ['CONCLUIDO', 'ENCERRADO', 'CANCELADO', 'CANCELADA'].includes(evento.status);

  return (
    <Link href={`/eventos/${evento.id}`} className={styles.eventCard} aria-label={`Ver programação ${evento.nome}`}>
      <div className={styles.eventMedia}>
        {evento.imagemUrl && (
          <img src={evento.imagemUrl} alt="" loading="lazy" className={styles.mediaImage} />
        )}
        <span className={styles.dateChip}>
          <strong>{dia}</strong>
          <span>{mes}</span>
        </span>
        <span className={`${ui.badge} ${encerrado ? ui.badgeGray : ui.badgeGold} ${styles.mediaBadge}`}>
          {status}
        </span>
      </div>
      <div className={styles.eventBody}>
        <h3>{evento.nome}</h3>
        {evento.tema && <p className={styles.cardSubtitle}>{evento.tema}</p>}
        <div className={styles.eventMeta}>
          {completo && (
            <span>
              <CalendarDays aria-hidden="true" />
              {completo}
              {hora ? ` às ${hora}` : ''}
            </span>
          )}
          {evento.local && (
            <span>
              <MapPin aria-hidden="true" />
              {evento.local}
            </span>
          )}
          {evento.preletores && (
            <span>
              <Mic2 aria-hidden="true" />
              {evento.preletores}
            </span>
          )}
        </div>
        <div className={styles.cardFooter}>
          <span className={ui.tiny}>{evento.aceitaInscricoes ? 'Inscrições abertas' : 'Programação da igreja'}</span>
          <span className={styles.cardAction}>
            Ver detalhes
            <ArrowRight aria-hidden="true" />
          </span>
        </div>
      </div>
    </Link>
  );
}

export function SermaoCard({ pregacao }: { pregacao: PregacaoPublica }) {
  const referencia = getReferencia(pregacao);
  const href = pregacao.slug ? `/pregacoes/${pregacao.slug}` : '/pregacoes';

  return (
    <Link href={href} className={styles.sermonCard} aria-label={`Assistir ${pregacao.titulo}`}>
      <div className={styles.sermonCover}>
        {pregacao.capaUrl && <img src={pregacao.capaUrl} alt="" loading="lazy" className={styles.mediaImage} />}
        <span className={styles.playBtn}>
          <Play aria-hidden="true" />
        </span>
        {pregacao.tema && (
          <span className={`${ui.badge} ${ui.badgeGold} ${styles.sermonBadge}`}>{pregacao.tema}</span>
        )}
      </div>
      <div className={styles.sermonBody}>
        <h3>{pregacao.titulo}</h3>
        <div className={styles.sermonMeta}>
          {pregacao.pregadorNome && (
            <span>
              <UserRound aria-hidden="true" />
              {pregacao.pregadorNome}
            </span>
          )}
          {pregacao.data && (
            <span>
              <CalendarDays aria-hidden="true" />
              {formatarDataCurta(pregacao.data)}
            </span>
          )}
        </div>
        <div className={styles.cardFooter}>
          <span className={styles.cardAction}>
            {referencia ? (
              <>
                <BookOpen aria-hidden="true" />
                {referencia}
              </>
            ) : (
              'Assistir mensagem'
            )}
          </span>
          <ArrowRight aria-hidden="true" />
        </div>
      </div>
    </Link>
  );
}

export function CongregacaoCard({ congregacao }: { congregacao: CongregacaoPublica }) {
  const href = congregacao.slug ? `/igreja/${congregacao.slug}` : '/lideranca';

  return (
    <Link href={href} className={styles.congCard}>
      <div className={styles.congTop}>
        <span className={styles.congIcon}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={resolveChurchLogo(congregacao.slug, congregacao.logoUrl)}
            alt=""
            className={styles.congLogo}
            aria-hidden="true"
          />
        </span>
        <span className={`${ui.badge} ${ui.badgeGray}`}>Congregação</span>
      </div>
      <h3>{congregacao.nome}</h3>
      {congregacao.endereco && (
        <p>
          <MapPin aria-hidden="true" />
          {congregacao.endereco}
        </p>
      )}
      {congregacao.telefone && (
        <p>
          <Phone aria-hidden="true" />
          {congregacao.telefone}
        </p>
      )}
      {congregacao.descricao && <p className={styles.congDesc}>{congregacao.descricao}</p>}
      <div className={styles.cardFooter}>
        <span className={ui.tiny}>Portal da congregação</span>
        <span className={styles.cardAction}>
          Conhecer
          <ArrowRight aria-hidden="true" />
        </span>
      </div>
    </Link>
  );
}

export function AlbumTile({ item }: { item: GaleriaItemPublico }) {
  return (
    <Link href="/galeria" className={styles.albumTile} aria-label={`Abrir galeria: ${item.titulo || 'momento'}`}>
      {item.url && <img src={item.url} alt={item.titulo || 'Momento da igreja'} loading="lazy" />}
      <span className={styles.albumCount}>
        <Camera aria-hidden="true" />
        Foto
      </span>
      <span className={styles.albumCap}>
        <strong>{item.titulo || 'Momento da igreja'}</strong>
        {item.momentoItem && (
          <span>
            <CalendarDays aria-hidden="true" />
            {item.momentoItem}
          </span>
        )}
      </span>
    </Link>
  );
}

export function LiderCard({ lider }: { lider: LiderPublico }) {
  return (
    <Link href="/lideranca" className={styles.leaderCard}>
      <span className={styles.leaderPhoto}>
        {lider.fotoUrl ? <img src={lider.fotoUrl} alt="" loading="lazy" /> : initials(lider.nome)}
      </span>
      <h3>{lider.nome}</h3>
      {lider.cargo && <span className={styles.leaderRole}>{lider.cargo}</span>}
      {lider.congregacao && (
        <span className={styles.leaderCong}>
          <MapPin aria-hidden="true" />
          {lider.congregacao}
        </span>
      )}
    </Link>
  );
}

export function AvisoRow({ aviso }: { aviso: AvisoPublico }) {
  const urgente = aviso.urgencia?.toUpperCase() === 'URGENTE';
  return (
    <div className={styles.noticeRow}>
      <span className={`${styles.noticeIcon} ${urgente ? styles.noticeIconUrgent : ''}`}>
        <BookOpen aria-hidden="true" />
      </span>
      <span className={styles.noticeContent}>
        <strong>{aviso.titulo}</strong>
        <small>
          {aviso.categoria || 'Aviso'}
          {aviso.comecaEm ? ` · ${formatarDataCurta(aviso.comecaEm)}` : ''}
        </small>
      </span>
      <span className={`${ui.badge} ${urgente ? ui.badgeRed : aviso.destaque ? ui.badgeGold : ui.badgeGray}`}>
        {urgente ? 'Urgente' : aviso.destaque ? 'Destaque' : aviso.categoria || 'Aviso'}
      </span>
    </div>
  );
}
