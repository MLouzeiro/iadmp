'use client';

import { useParams } from 'next/navigation';
import PortalHome from '@/components/public/portal/PortalHome';

export default function IgrejaHomePage() {
  const params = useParams<{ slug: string }>();
  return <PortalHome slug={params.slug} />;
}
