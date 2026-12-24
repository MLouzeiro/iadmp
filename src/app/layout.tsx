import type { Metadata } from 'next';
import { Montserrat, Playfair_Display } from 'next/font/google';
import './globals.css';
import ClientLayout from '@/components/theme/ClientLayout';

const montserrat = Montserrat({
  subsets: ['latin'],
  weight: ['300', '400', '500', '600', '700', '800'],
  variable: '--font-montserrat',
  display: 'swap',
});

const playfair = Playfair_Display({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-playfair',
  display: 'swap',
});

const themeInitScript = `
(function () {
  try {
    var saved = localStorage.getItem('iadmp-theme') || 'dark';
    var theme = saved === 'auto'
      ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
      : saved;
    if (theme === 'light' || theme === 'dark') {
      document.documentElement.setAttribute('data-theme', theme);
      document.documentElement.style.colorScheme = theme;
    }
  } catch (e) {}
})();
`;

export const metadata: Metadata = {
  title: 'IADMP - Igreja Assembleia de Deus Missão da Promessa',
  description: 'Site oficial da Igreja Assembleia de Deus Missão da Promessa - IADMP. Uma comunidade de fé, amor e esperança.',
  keywords: ['igreja', 'assembleia de deus', 'missão da promessa', 'IADMP', 'culto', 'worship', 'fé', 'comunhão'],
  icons: { icon: '/images/logo.png' },
  openGraph: {
    title: 'IADMP - Igreja Assembleia de Deus Missão da Promessa',
    description: 'Site oficial da Igreja Assembleia de Deus Missão da Promessa',
    type: 'website',
    locale: 'pt_BR',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="pt-BR"
      data-theme="dark"
      className={`${montserrat.variable} ${playfair.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body suppressHydrationWarning>
        <ClientLayout>{children}</ClientLayout>
      </body>
    </html>
  );
}
