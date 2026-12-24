import 'server-only';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DEFAULT_ICON } from '../_brand/default-icon';
import { COMPANY_SIGN_UP_PATH, SITE_SIGN_IN_PATH } from '../admin/_entry/copy';
import { siteBrand, siteOrigin, type SiteBrand } from './settings';
import { offersSignUp } from './sign-up';

const FILES = '/assets/site/';
const DESCRIPTION =
  'An open-source LMS you host yourself. Courses, people, coaches and progress, on infrastructure you control.';

const escape = (text: string): string =>
  text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

const LINK = 'text-decoration: none; padding: 10px 0';

/** Beside a logo the page says "LMS". Without one it shows the icon and the whole name. */
const logo = (address: string | null, name: string): [string, string] =>
  address === null ? [DEFAULT_ICON, escape(name)] : [escape(address), 'LMS'];

/** "Sign up" is the main button only while a company can sign up. If not, "Log in" is. */
function buttons(signUp: boolean) {
  const logIn = `<a href="${SITE_SIGN_IN_PATH}"`;
  return {
    enter: signUp ? COMPANY_SIGN_UP_PATH : SITE_SIGN_IN_PATH,
    enterLabel: signUp ? 'Sign up' : 'Log in',
    logIn: signUp ? `${logIn} class="links quiet" style="color: #10454b; ${LINK}">Log in</a>` : '',
    logInPhone: signUp ? `${logIn}>Log in</a>` : '',
  };
}

/** "Let us run it" is true only where a company can sign up. */
const withoutHosted = (html: string): string =>
  html.replace(/<!--hosted-->[\s\S]*<!--\/hosted-->/, '');

function values(brand: SiteBrand, signUp: boolean): Record<string, string> {
  const [light, lightText] = logo(brand.logoOnLight, brand.name);
  const [dark, darkText] = logo(brand.logoOnDark, brand.name);
  const { ownerUrl } = brand;
  return {
    ...buttons(signUp),
    name: escape(brand.name),
    logo: light,
    logoText: lightText,
    logoOnDark: dark,
    logoOnDarkText: darkText,
    mark: escape(brand.mark),
    ownerLink: ownerUrl
      ? `<a href="${escape(ownerUrl.href)}" style="color: #ffffff; ${LINK}">${escape(ownerUrl.host)}</a>`
      : '',
  };
}

function head(brand: SiteBrand): string {
  const origin = siteOrigin();
  const title = escape(`${brand.name}, the open-source LMS you host yourself`);
  const address =
    origin === null
      ? ''
      : `<meta property="og:url" content="${origin}/">
<meta property="og:image" content="${origin}/entry/team.webp">
<link rel="canonical" href="${origin}/">`;
  return `<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<meta name="description" content="${DESCRIPTION}">
<meta name="theme-color" content="#fcf5ea">
<meta property="og:type" content="website">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${DESCRIPTION}">
${address}
<link rel="icon" href="${escape(brand.mark)}">
<link rel="preload" href="${FILES}fonts/inter.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${FILES}styles.css">
<script src="${FILES}site.js" defer></script>
<script src="${FILES}alive.js" type="module"></script>`;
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

let template: Promise<string> | undefined;
// The build copies this file along: see outputFileTracingIncludes in next.config.mjs.
const landing = (): Promise<string> =>
  (template ??= readFile(join(process.cwd(), 'app', '_site', 'landing.html'), 'utf8'));

/** The page for visitors at the bare address: plain HTML, with none of the app's own code. */
export async function frontPage(): Promise<Response> {
  const brand = siteBrand();
  const [text, signUp] = await Promise.all([landing(), offersSignUp()]);
  const filled = values(brand, signUp);
  const body = (signUp ? text : withoutHosted(text)).replace(
    /\{\{(\w+)\}\}/g,
    (_, key: string) => filled[key] ?? '',
  );
  const html = `<!doctype html>
<html lang="en" data-base="${FILES}">
<head>
${head(brand)}
</head>
<body>
${body}
</body>
</html>
`;
  return new Response(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      // The same address leads a signed-in person to their LMS.
      'Cache-Control': 'private, no-cache',
      'Content-Security-Policy': contentPolicy(brand),
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
    },
  });
}
