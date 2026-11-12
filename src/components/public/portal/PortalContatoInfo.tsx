'use client';

import { useEffect, useState } from 'react';
import { Mail, MapPin, Phone } from 'lucide-react';
import { fetchJson, apenasDigitos } from '@/components/public/portal/portal-fetch';
import type { FooterInfo } from '@/components/public/portal/portal-types';
import ui from '@/components/public/portal/portal-ui.module.css';

export default function PortalContatoInfo() {
  const [info, setInfo] = useState<FooterInfo | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchJson<FooterInfo>('/api/public/footer-info', controller.signal)
      .then((data) => setInfo(data))
      .catch(() => setInfo(null));
    return () => controller.abort();
  }, []);

  const temAlgo = Boolean(
    info && (info.rodapeEndereco || info.rodapeTelefone || info.rodapeWhatsapp || info.rodapeEmail)
  );

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      {temAlgo && info ? (
        <>
          {info.rodapeEndereco && (
            <div className={ui.infoCard}>
              <span className={ui.infoIcon}>
                <MapPin aria-hidden="true" />
              </span>
              <div>
                <h3>Endereço</h3>
                <p>{info.rodapeEndereco}</p>
              </div>
            </div>
          )}
          {(info.rodapeTelefone || info.rodapeWhatsapp) && (
            <div className={ui.infoCard}>
              <span className={ui.infoIcon}>
                <Phone aria-hidden="true" />
              </span>
              <div>
                <h3>Telefone</h3>
                <p style={{ display: 'grid', gap: 2 }}>
                  {info.rodapeTelefone && (
                    <a href={`tel:+55${apenasDigitos(info.rodapeTelefone)}`}>{info.rodapeTelefone}</a>
                  )}
                  {info.rodapeWhatsapp && (
                    <a
                      href={`https://wa.me/55${apenasDigitos(info.rodapeWhatsapp)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      WhatsApp: {info.rodapeWhatsapp}
                    </a>
                  )}
                </p>
              </div>
            </div>
          )}
          {info.rodapeEmail && (
            <div className={ui.infoCard}>
              <span className={ui.infoIcon}>
                <Mail aria-hidden="true" />
              </span>
              <div>
                <h3>E-mail</h3>
                <a href={`mailto:${info.rodapeEmail}`}>{info.rodapeEmail}</a>
              </div>
            </div>
          )}
        </>
      ) : (
        <div className={ui.infoCard}>
          <span className={ui.infoIcon}>
            <Mail aria-hidden="true" />
          </span>
          <div>
            <h3>Prefere falar agora?</h3>
            <p>Use o formulário ao lado e responderemos o mais breve possível.</p>
          </div>
        </div>
      )}
    </div>
  );
}
