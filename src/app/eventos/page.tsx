import type { Metadata } from 'next';
import PageHero from '@/components/public/portal/PageHero';
import PortalEventosPage, {
  EventosCtaBand,
} from '@/components/public/portal/PortalEventosPage';

export const metadata: Metadata = {
  title: 'Eventos — IADMPMA',
  description: 'Programações, eventos e encontros da igreja.',
};

export default function EventosPage() {
  return (
    <>
      <PageHero
        crumbs={['Início', 'Eventos']}
        title="Programações da igreja"
        sub="Eventos, cultos especiais e encontros para você participar e convidar quem você ama."
      />
      <PortalEventosPage />
      <EventosCtaBand />
    </>
  );
}
