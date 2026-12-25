import { notFound } from 'next/navigation';
import { GUIDE_GROUPS } from '../_site/docs/menu';
import { pathOf } from '../_site/docs/library';
import { showsFrontPage, siteOrigin } from '../_site/settings';

export const dynamic = 'force-dynamic';

export function GET(): Response {
  const origin = siteOrigin();
  if (!showsFrontPage() || origin === null) {
    notFound();
  }
  const guides = GUIDE_GROUPS.flatMap(({ pages }) => pages.map(({ file }) => pathOf(file)));
  const urls = ['/', ...guides].map((path) => `<url><loc>${origin}${path}</loc></url>`);
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join('\n')}
</urlset>
`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml' } });
}
