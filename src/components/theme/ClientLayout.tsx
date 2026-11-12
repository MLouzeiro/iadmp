'use client';

import { usePathname } from 'next/navigation';
import { SessionProvider } from 'next-auth/react';
import { ThemeProvider } from '@/components/theme/ThemeProvider';
import { ToastProvider } from '@/components/ui/Toast';
import PortalShell from '@/components/public/portal/PortalShell';
import '@/components/public/site/novosite.css';

export default function ClientLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isLoginPage = pathname === '/admin/login' || pathname === '/login';
  const isAdmin = pathname.startsWith('/admin');
  const isIgreja = pathname.startsWith('/igreja');
  const isPortalPublico = !isAdmin && !isIgreja && !isLoginPage;

  return (
    <SessionProvider>
      <ThemeProvider>
        <ToastProvider>
          {isPortalPublico ? (
            <PortalShell>{children}</PortalShell>
          ) : (
            <main suppressHydrationWarning>{children}</main>
          )}
        </ToastProvider>
      </ThemeProvider>
    </SessionProvider>
  );
}
