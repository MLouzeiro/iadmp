import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import PageHero from '@/components/public/portal/PageHero';
import PortalStatsMini from '@/components/public/portal/PortalStatsMini';
import PortalPilares from '@/components/public/portal/PortalPilares';
import PortalLiderancaList from '@/components/public/portal/PortalLiderancaList';
import { aboutSections } from '@/data/site-data';
import ui from '@/components/public/portal/portal-ui.module.css';
import cardStyles from '@/components/public/portal/PortalCards.module.css';

export const metadata: Metadata = {
  title: 'A Igreja — IADMPMA',
  description: 'Conheça a história, os pilares e a liderança da nossa igreja.',
};

export default function SobrePage() {
  const imagens = aboutSections.filter((section) => section.image).slice(0, 3);

  return (
    <>
      <PageHero
        crumbs={['Início', 'A Igreja']}
        title={<>Uma história de fé,<br />família e promessa.</>}
        sub="Conheça a Igreja Assembleia de Deus Ministério da Promessa: nossa história, missão, valores e a liderança que Deus levantou para servir."
      />

      <section className={ui.section}>
        <div className={`${ui.container} ${ui.grid2}`}>
          <div>
            <span className={ui.kicker}>Nossa história</span>
            <h2 className={ui.sectionTitle} style={{ textAlign: 'left', margin: '0 0 12px' }}>
              Igreja Assembleia de Deus Ministério da Promessa
            </h2>
            <p className={ui.histPar}>
              O Ministério da Promessa nasceu do desejo de anunciar Jesus e viver a Palavra em comunidade:
              adorar em espírito e verdade, cuidar de pessoas e preparar o corpo de Cristo para servir.
            </p>
            <p className={ui.histPar}>
              Aos domingos e nos demais encontros da semana, buscamos uma adoração que transforma:
              oração, ensino da Palavra, comunhão dos irmãos e missão — dentro e fora das quatro paredes.
            </p>
            <PortalStatsMini />
          </div>
          {imagens.length > 0 && (
            <div style={{ display: 'grid', gap: 12 }}>
              {imagens.map((section) => (
                <div key={section.id} className={`${cardStyles.albumTile} ${ui.tileBtn}`}>
                  <img src={section.image} alt={section.title} loading="lazy" />
                  <span className={cardStyles.albumCap}>{section.title}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <PortalPilares />
      <PortalLiderancaList limit={4} />

      <section className={ui.ctaBand}>
        <div className={`${ui.container} ${ui.ctaInner}`}>
          <div>
            <h2 className={ui.ctaTitle}>Quer conhecer a igreja?</h2>
            <p className={ui.ctaText}>Será um prazer recebê-lo em um dos nossos cultos ou encontros.</p>
          </div>
          <div className={ui.ctaActions}>
            <Link href="/eventos" className={`${ui.btn} ${ui.btnPrimary}`}>
              Ver programação
            </Link>
            <Link href="/contato" className={`${ui.btn} ${ui.btnGhost}`}>
              Falar com a secretaria
              <ArrowRight aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
