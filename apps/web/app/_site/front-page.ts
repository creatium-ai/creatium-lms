import 'server-only';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { SITE_SIGN_IN_PATH } from '../admin/_entry/copy';
import { answer, escape, fill, logo, mainButton } from './document';
import { siteBrand, type SiteBrand } from './settings';
import { offersSignUp } from './sign-up';

export const DESCRIPTION =
  'An open-source LMS you host yourself. Courses, people, coaches and progress, on infrastructure you control.';
const LINK = 'text-decoration: none; padding: 10px 0';

/** Beside "Sign up", and in the menu on a phone. */
const quietLogIn = {
  logIn: `<a href="${SITE_SIGN_IN_PATH}" class="links quiet" style="color: #10454b; ${LINK}">Log in</a>`,
  logInPhone: `<a href="${SITE_SIGN_IN_PATH}">Log in</a>`,
};

/** The price for our servers is true only where a company can sign up. */
const withoutHosted = (html: string): string =>
  html.replace(/<!--hosted-->[\s\S]*<!--\/hosted-->/, '');

function values(brand: SiteBrand, signUp: boolean): Record<string, string> {
  const [light, lightText] = logo(brand.logoOnLight, brand.name);
  const [dark, darkText] = logo(brand.logoOnDark, brand.name);
  const { ownerUrl } = brand;
  return {
    ...mainButton(signUp),
    ...(signUp ? quietLogIn : {}),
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

let template: Promise<string> | undefined;
// The build copies this file along: see outputFileTracingIncludes in next.config.mjs.
const landing = (): Promise<string> =>
  (template ??= readFile(join(process.cwd(), 'app', '_site', 'landing.html'), 'utf8'));

/** The page for visitors at the bare address. */
export async function frontPage(): Promise<Response> {
  const brand = siteBrand();
  const [text, signUp] = await Promise.all([landing(), offersSignUp()]);
  return answer({
    title: `${brand.name}, the open-source LMS you host yourself`,
    description: DESCRIPTION,
    path: '/',
    body: fill(signUp ? text : withoutHosted(text), values(brand, signUp)),
  });
}
