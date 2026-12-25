import 'server-only';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { answer, fill, logo, mainButton } from '../document';
import { siteBrand } from '../settings';
import { offersSignUp } from '../sign-up';
import { actions } from './actions';
import { allGuides, pathOf, type GuidePage } from './library';
import { CHEVRON, render, type Rendered } from './markdown';
import { GUIDE_GROUPS } from './menu';

const LENS =
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>';
const BIRDS =
  '<svg class="birds" viewBox="0 0 90 40" fill="none" stroke="#10454b" stroke-width="1.700" stroke-linecap="round" aria-hidden="true"><g><path d="M4 20q6-8 12 0q6-8 12 0"/></g><g><path d="M36 9q5-7 10 0q5-7 10 0"/></g><g><path d="M56 28q4-6 8 0q4-6 8 0"/></g></svg>';

let template: Promise<string> | undefined;
const shell = (): Promise<string> =>
  (template ??= readFile(join(process.cwd(), 'app', '_site', 'docs', 'shell.html'), 'utf8'));

/** The start of the docs opens on a picture, with the search box in it. */
const withBand = (html: string): string =>
  html.replace(
    /^(<h1>.*?<\/h1><p class="lead">.*?<\/p>)/,
    (words) =>
      `<div class="band"><img class="sky" src="/assets/site/img/dusk.webp" alt="">${BIRDS}<div class="in">${words}<button class="big" data-find>${LENS}Search the docs</button></div></div>`,
  );

const menuOf = (guide: GuidePage): string =>
  GUIDE_GROUPS.map(({ title, pages }) => {
    const links = pages.map(
      (page) =>
        `<a href="${pathOf(page.file)}"${page.file === guide.file ? ' aria-current="page"' : ''}>${page.title}</a>`,
    );
    return `<details name="guides"${title === guide.group ? ' open' : ''}><summary>${title}${CHEVRON}</summary>${links.join('')}</details>`;
  }).join('');

const contentsOf = ({ headings }: Rendered): string =>
  headings.length === 0
    ? ''
    : `<p>On this page</p>${headings.map(({ id, html }) => `<a href="#${id}">${html}</a>`).join('')}`;

function besideOf(guides: readonly GuidePage[], at: number): string {
  const link = (label: string, guide: GuidePage | undefined) =>
    guide ? `<a href="${pathOf(guide.file)}"><small>${label}</small>${guide.title}</a>` : '';
  return link('Previous', guides[at - 1]) + link('Next', guides[at + 1]);
}

function bodyOf(guide: GuidePage, isHome: boolean, { html }: Rendered): string {
  const body = html.replace('<!--acts-->', () => (isHome ? '' : actions(guide)));
  return isHome ? withBand(body) : body;
}

/** One guide, or null when there is none by that name. Without a name: the start of the docs. */
export async function guidePage(file: string | null): Promise<Response | null> {
  const guides = await allGuides();
  const at = file === null ? 0 : guides.findIndex((guide) => guide.file === file);
  const guide = guides[at];
  if (!guide) {
    return null;
  }
  const isHome = at === 0;
  const rendered = render(guide.markdown, {
    to: pathOf,
    logoOf: (name) => guides.find((other) => other.file === name)?.logo,
  });
  const { name, logoOnLight } = siteBrand();
  const [picture, text] = logo(logoOnLight, name);
  const body = fill(await shell(), {
    ...mainButton(await offersSignUp()),
    logo: picture,
    logoText: text,
    lens: LENS,
    home: isHome ? ' home' : '',
    group: guide.group,
    side: menuOf(guide),
    body: bodyOf(guide, isHome, rendered),
    toc: contentsOf(rendered),
    next: besideOf(guides, at),
  });
  const title = isHome ? `Docs | ${name}` : `${guide.title} | ${name} docs`;
  return answer({
    title,
    description: guide.lead,
    path: pathOf(guide.file),
    body,
    guide: guide.file,
  });
}
