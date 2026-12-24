import { notFound } from 'next/navigation';
import { showsFrontPage, siteOrigin } from '../_site/settings';

export const dynamic = 'force-dynamic';

export function GET(): Response {
  const origin = siteOrigin();
  if (!showsFrontPage() || origin === null) {
    notFound();
  }
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
<url><loc>${origin}/</loc></url>
</urlset>
`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml' } });
}
