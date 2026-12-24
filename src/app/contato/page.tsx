import type { Metadata } from 'next';
import PageHero from '@/components/public/portal/PageHero';
import PortalContatoForm from '@/components/public/portal/PortalContatoForm';
import PortalContatoInfo from '@/components/public/portal/PortalContatoInfo';
import { faqs } from '@/data/site-data';
import ui from '@/components/public/portal/portal-ui.module.css';

export const metadata: Metadata = {
  title: 'Contato — IADMPMA',
  description: 'Fale conosco: endereço, telefone, e-mail e formulário de contato.',
};

export default function ContatoPage() {
  return (
    <>
      <PageHero
        crumbs={['Início', 'Contato']}
        title="Fale com a gente"
        sub="Dúvidas, orações, visitas ou testemunho — responderemos com alegria."
      />
      <section className={ui.section}>
        <div className={`${ui.container} ${ui.grid2}`}>
          <div className={ui.panel}>
            <div className={ui.panelHead}>
              <div>
                <h2 className={ui.panelTitle}>Envie uma mensagem</h2>
                <p className={ui.panelHint}>Respondemos em até 1 dia útil.</p>
              </div>
            </div>
            <div className={ui.panelBody}>
              <PortalContatoForm />
            </div>
          </div>
          <PortalContatoInfo />
        </div>
      </section>

      {faqs.length > 0 && (
        <section className={`${ui.section} ${ui.sectionAlt}`}>
          <div className={ui.container}>
            <div className={ui.sectionHead}>
              <div>
                <span className={ui.kicker}>Perguntas frequentes</span>
                <h2 className={ui.sectionTitle}>Talvez sua dúvida já tenha resposta</h2>
              </div>
            </div>
            <div className={ui.faqList} style={{ maxWidth: 760, margin: '0 auto' }}>
              {faqs.map((faq) => (
                <details key={faq.id} className={ui.faqItem}>
                  <summary>{faq.question}</summary>
                  <div className={ui.faqBody}>{faq.answer}</div>
                </details>
              ))}
            </div>
          </div>
        </section>
      )}
    </>
  );
}
