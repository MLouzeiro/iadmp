'use client';

import { useParams, usePathname } from 'next/navigation';
import { SessionProvider } from 'next-auth/react';
import { ThemeProvider } from '@/components/theme/ThemeProvider';
import { ToastProvider } from '@/components/ui/Toast';
import PortalShell from '@/components/public/portal/PortalShell';
import Assistant from '@/components/assistant/Assistant';
import '@/components/public/site/novosite.css';

export default function ClientLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const params = useParams<{ slug?: string }>();
  const isLoginPage = pathname === '/admin/login' || pathname === '/login';
  const isAdmin = pathname.startsWith('/admin');
  const isIgreja = pathname.startsWith('/igreja');
  const isPortalPublico = !isAdmin && !isLoginPage;
  const churchSlug = isIgreja ? params.slug : undefined;

  return (
    <SessionProvider>
      <ThemeProvider key={churchSlug || 'global'} slug={churchSlug}>
        <ToastProvider>
          {isPortalPublico ? (
            <PortalShell slug={churchSlug}>{children}</PortalShell>
          ) : (
            <main suppressHydrationWarning>{children}</main>
          )}
          <Assistant slug={churchSlug} />
        </ToastProvider>
      </ThemeProvider>
    </SessionProvider>
  );
}
