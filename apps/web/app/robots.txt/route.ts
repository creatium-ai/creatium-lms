import { notFound } from 'next/navigation';
import { showsFrontPage, siteOrigin } from '../_site/settings';

export const dynamic = 'force-dynamic';

// The other pages stay open to crawlers, which must read "noindex" there (_site/indexing.ts).
const RULES = [
  'User-agent: *',
  'Allow: /',
  ...['/auth/', '/admin-api/', '/learner-api/'].map((path) => `Disallow: ${path}`),
];

export function GET(): Response {
  if (!showsFrontPage()) {
    notFound();
  }
  const origin = siteOrigin();
  const lines = origin === null ? RULES : [...RULES, '', `Sitemap: ${origin}/sitemap.xml`];
  return new Response(`${lines.join('\n')}\n`, { headers: { 'Content-Type': 'text/plain' } });
}
