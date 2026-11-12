import type { Metadata } from 'next';
import PageHero from '@/components/public/portal/PageHero';
import PortalLiderancaPage from '@/components/public/portal/PortalLiderancaPage';

export const metadata: Metadata = {
  title: 'Liderança — IADMPMA',
  description: 'Pastores, dirigentes e líderes da nossa igreja.',
};

export default function LiderancaPage() {
  return (
    <>
      <PageHero
        crumbs={['Início', 'Liderança']}
        title="Nossa liderança"
        sub="Pastores, dirigentes e líderes que Deus levantou para pastorear e servir."
      />
      <PortalLiderancaPage />
    </>
  );
}
