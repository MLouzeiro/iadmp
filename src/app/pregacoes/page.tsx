import type { Metadata } from 'next';
import PageHero from '@/components/public/portal/PageHero';
import PortalPregacoesPage from '@/components/public/portal/PortalPregacoesPage';

export const metadata: Metadata = {
  title: 'Pregações — IADMPMA',
  description: 'Mensagens e pregações da Palavra para edificar sua fé.',
};

export default function PregacoesPage() {
  return (
    <>
      <PageHero
        crumbs={['Início', 'Pregações']}
        title="Pregações e mensagens"
        sub="A Palavra pregada com unção, para ouvir, assistir e meditar a qualquer hora."
      />
      <PortalPregacoesPage />
    </>
  );
}
