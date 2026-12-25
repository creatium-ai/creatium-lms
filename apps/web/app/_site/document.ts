import 'server-only';
import { COMPANY_SIGN_UP_PATH, SITE_SIGN_IN_PATH } from '../admin/_entry/copy';
import { DEFAULT_ICON } from '../_brand/default-icon';
import { googleAnalyticsId } from './analytics';
import { siteBrand, siteOrigin, type SiteBrand } from './settings';

export const FILES = '/assets/site/';

export const escape = (text: string): string =>
  text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

/** Puts the values in a page's `{{places}}`. */
export const fill = (template: string, values: Readonly<Record<string, string>>): string =>
  template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key] ?? '');

/** "Sign up" is the main button only while a company can sign up. If not, "Log in" is. */
export const mainButton = (signUp: boolean) =>
  signUp
    ? { enter: COMPANY_SIGN_UP_PATH, enterLabel: 'Sign up' }
    : { enter: SITE_SIGN_IN_PATH, enterLabel: 'Log in' };

/** Beside a logo the page says "LMS". Without one it shows the icon and the whole name. */
export const logo = (address: string | null, name: string): [string, string] =>
  address === null ? [DEFAULT_ICON, escape(name)] : [escape(address), 'LMS'];

export interface SitePage {
  title: string;
  description: string;
  /** Its address on this site. */
  path: string;
  body: string;
  /** The guide it shows, for the scripts and for assistants. */
  guide?: string;
  status?: number;
}

function addresses(path: string): string {
  const origin = siteOrigin();
  return origin === null
    ? ''
    : `<meta property="og:url" content="${origin}${path}">
<meta property="og:image" content="${origin}/entry/team.webp">
<link rel="canonical" href="${origin}${path}">`;
}

/** Not for an address that has no page: whatever was typed there would be sent. */
const countsVisit = (page: SitePage): boolean =>
  page.status !== 404 && googleAnalyticsId() !== null;

function head(page: SitePage, brand: SiteBrand): string {
  const title = escape(page.title);
  const description = escape(page.description);
  const markdown = page.guide
    ? `<link rel="alternate" type="text/markdown" href="/docs/${page.guide}.md">`
    : '';
  return `<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<meta name="description" content="${description}">
<meta name="theme-color" content="#fcf5ea">
<meta property="og:type" content="website">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
${page.status === 404 ? '' : addresses(page.path)}
<link rel="icon" href="${escape(brand.mark)}">
<link rel="preload" href="${FILES}fonts/inter.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${FILES}styles.css">
${markdown}
<script src="${FILES}site.js" defer></script>
<script src="${FILES}alive.js" type="module"></script>${
    countsVisit(page) ? `\n<script src="${FILES}visit.js" defer></script>` : ''
  }`;
}

/** The logos may come from another site. Nothing else on the page may. */
function contentPolicy({ logoOnLight, logoOnDark, mark }: SiteBrand): string {
  const others = [logoOnLight, logoOnDark, mark]
    .filter((address) => address?.startsWith('https://'))
    .map((address) => new URL(address as string).origin);
  return [
    "default-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    ['img-src', "'self'", 'data:', ...new Set(others)].join(' '),
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join('; ');
}

/** A whole page of the site: plain HTML, with none of the app's own code. */
export function answer(page: SitePage): Response {
  const brand = siteBrand();
  const html = `<!doctype html>
<html lang="en" data-base="${FILES}" data-guide="${page.guide ?? ''}">
<head>
${head(page, brand)}
</head>
<body>
${page.body}
</body>
</html>
`;
  return new Response(html, {
    status: page.status ?? 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      // The front page's address leads a signed-in person to their LMS.
      'Cache-Control': 'private, no-cache',
      'Content-Security-Policy': contentPolicy(brand),
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
    },
  });
}
