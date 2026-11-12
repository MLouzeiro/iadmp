import type { Metadata } from 'next';
import PageHero from '@/components/public/portal/PageHero';
import PortalGaleriaPage from '@/components/public/portal/PortalGaleriaPage';

export const metadata: Metadata = {
  title: 'Galeria — IADMPMA',
  description: 'Momentos e memórias da nossa igreja em fotos.',
};

export default function GaleriaPage() {
  return (
    <>
      <PageHero
        crumbs={['Início', 'Galeria']}
        title="Nossos momentos"
        sub="Fotos que registram a vida, a alegria e a comunhão da nossa igreja."
      />
      <PortalGaleriaPage />
    </>
  );
}
