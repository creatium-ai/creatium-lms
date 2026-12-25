import 'server-only';
import { GUIDE_GROUPS, pathOf } from './docs/menu';
import { siteOrigin } from './settings';

const GOOGLE_ID = /^G-[A-Z0-9]{4,20}$/;
let told = false;

/**
 * The Google Analytics ID for the public pages, or null: then no page sends anything to anyone.
 * It is written into HTML, so anything that does not look like an ID counts as none.
 */
export function googleAnalyticsId(): string | null {
  const id = process.env.SITE_ANALYTICS_GOOGLE_ID?.trim() ?? '';
  if (GOOGLE_ID.test(id)) {
    return id;
  }
  if (id && !told) {
    told = true;
    console.error('SITE_ANALYTICS_GOOGLE_ID is not a Google Analytics ID (G-XXXXXXX). Not used.');
  }
  return null;
}

/**
 * The only page of the app that lets Google in. `sandbox` gives it no origin, so what runs there
 * cannot read the page around it, or read or set cookies.
 */
const COUNT_POLICY = [
  "default-src 'none'",
  "script-src 'self' https://www.googletagmanager.com",
  // Google answers visitors from the EU at the second address.
  'connect-src https://www.google-analytics.com https://region1.google-analytics.com',
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'self'",
  'sandbox allow-scripts',
].join('; ');

// Only paths shipped with this build. Never copy a URL or title from the visitor.
const paths = [
  '/',
  '/sign-up',
  ...GUIDE_GROUPS.flatMap(({ pages }) => pages.map(({ file }) => pathOf(file))),
];

export function countFrame(id: string): Response {
  const origin = siteOrigin();
  if (!origin) {
    return new Response(null, { status: 404 });
  }
  return new Response(
    `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Visits</title>
<script src="/assets/site/count.js" data-id="${id}" data-origin="${origin}" data-paths="${paths.join(' ')}"></script>
</head>
</html>
`,
    {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy': COUNT_POLICY,
      },
    },
  );
}
