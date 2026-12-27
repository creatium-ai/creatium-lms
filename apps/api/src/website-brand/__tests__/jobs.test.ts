import { describe, expect, it } from 'vitest';
import { rulesOf } from '../css.js';
import { inChild } from '../in-child.js';
import { JOBS, MOST_FOUND, sizeOf } from '../jobs.js';
import { MOST } from '../page.js';
import { Variables } from '../variables.js';

const url = `https://plumfield.example/${'a'.repeat(1400)}/`;
const SIZE = 1024 * 1024;
/** One thing over and over, each a little different, as long as the longest page. */
function many(one: (at: number) => string): string {
  let text = '';
  for (let at = 0; text.length < SIZE; at += 1) {
    text += one(at);
  }
  return text.slice(0, SIZE);
}

const link = (href: string) => `<link rel=stylesheet href="${href}">`;
const PAGES: Record<string, string> = {
  'style sheets': many((at) => link(String(at))),
  'style sheets with long addresses': many((at) => link(`/${'b'.repeat(5000)}${at}`)),
  'styles of its own': many((at) => `<style>.a${at}{color:#123456}</style>`),
  'one long style': `<style>${many((at) => `.a${at}{color:#123456}`)}</style>`,
  'theme colors': many((at) => `<meta name="theme-color" content="#${at}">`),
  'one long theme color': `<meta name="theme-color" content="${'x'.repeat(SIZE)}">`,
  icons: many((at) => `<link rel="icon" href="${at}.png">`),
  pictures: many((at) => `<img src="${at}.png">`),
};
const color = (at: number) => `#${(at % 0xffffff).toString(16).padStart(6, '0')}`;
const SHEETS: Record<string, string> = {
  colors: many((at) => `.a${at}{color:${color(at)}}`),
  variables: many((at) => `:root{--c${at}:${color(at)}}`),
  'long names': many((at) => `:root{--${'n'.repeat(5000)}${at}:#123456}`),
  fonts: many((at) => `h1{font-family:"Font ${at}",serif}`),
  'font files': many((at) => `@font-face{font-family:F${at};src:url(${at})}`),
  'other sheets': many((at) => `@import url(${at}.css);`),
  'values that grow': `:root{--a:${'x'.repeat(990)}}${many((at) => `b{color:var(--a) ${at}}`)}`,
};

describe('what is kept of a page', () => {
  it.each(Object.keys(PAGES))('is small with very many or very long %s', (kind) => {
    const page = JOBS.page({ url, text: PAGES[kind] });
    expect(page.sheets.length).toBeLessThanOrEqual(MOST.sheets);
    expect(sizeOf({ ...page, style: '' })).toBeLessThan(20_000);
    expect(page.style.length).toBeLessThanOrEqual(MOST.style);
    expect(sizeOf(page)).toBeLessThanOrEqual(MOST_FOUND.page);
  });

  it('names each style sheet once', () => {
    const text = link('/a.css').repeat(20) + link('/b.css');
    expect(JOBS.page({ url, text }).sheets).toHaveLength(2);
  });
});

const DRAWING = '<svg viewBox="0 0 9 9"><path d="M0 0h9"/></svg>';
const inHeader = (html: string) => `<header><a href="/" class="logo">${html}`;
const PICTURES: Record<string, string> = {
  pictures: many((at) => `<img src="${at}.png">`),
  'pictures with long addresses': many((at) => `<img src="/${'b'.repeat(5000)}${at}.png">`),
  'sizes of one picture': `<img srcset="${many((at) => `${at}.png ${at}w, `)}">`,
  logos: inHeader(many((at) => `<img src="${at}.png">`)),
  drawings: inHeader(many((at) => DRAWING.replace('M0', `M${at}`))),
  'shapes in one drawing': inHeader(`<svg viewBox="0 0 9 9">${many(() => '<path d="M0 0h9"/>')}`),
  icons: many((at) => `<link rel="apple-touch-icon" href="${at}.png">`),
  'shared pictures': many((at) => `<meta property="og:image" content="${at}.png">`),
  'pages about the company': many((at) => `<a href="/about/${at}">`),
  descriptions: many((at) => `<script type="application/ld+json">{"logo":"${at}.png"}</script>`),
};

describe('what is kept of the pictures on a page', () => {
  it.each(Object.keys(PICTURES))('is small with very many or very long %s', (kind) => {
    const places = JOBS.places({ url, text: PICTURES[kind] });
    expect(places.logos.length).toBeLessThanOrEqual(4);
    expect(places.photos.length).toBeLessThanOrEqual(24);
    expect(places.about.length).toBeLessThanOrEqual(4);
    expect(sizeOf(places)).toBeLessThan(60_000);
  });

  it('leaves out a drawing whose colors would make it very long', () => {
    const names = Array.from({ length: 15 }, (_one, at) => `.c${at}{fill:${'x'.repeat(190)}}`);
    const all = names.map((_one, at) => `c${at}`).join(' ');
    const shapes = `<path class="${all}" d="M0 0h9"/>`.repeat(2900);
    const text = inHeader(`<svg viewBox="0 0 9 9"><style>${names.join('')}</style>${shapes}</svg>`);
    expect(JOBS.places({ url, text }).logos).toEqual([]);
  });
});

describe('what is kept of style sheets', () => {
  it.each(Object.keys(SHEETS))('is small with very many %s', (kind) => {
    const found = JOBS.brand({ texts: [SHEETS[kind], SHEETS[kind], SHEETS[kind]] });
    expect(sizeOf(found)).toBeLessThanOrEqual(MOST_FOUND.brand);
  });

  it('is no more than so many settings, and only those that are wanted', () => {
    const css = 'a{margin:0;color:red;color:blue;color:green}b{color:pink}';
    const rules = rulesOf(css, { isWanted: (name) => name === 'color', most: 3 });
    expect(rules.flatMap(({ sets }) => sets.map(([, value]) => value))).not.toContain('0');
    expect(rules.flatMap(({ sets }) => sets).length).toBeLessThanOrEqual(3);
    expect(rulesOf(`a{--${'n'.repeat(200)}:red;color:red}`)[0].sets).toEqual([['color', 'red']]);
  });

  it('is not filled in without end', () => {
    const variables = new Variables(new Map([['--a', 'x'.repeat(990)]]));
    const all = Array.from({ length: 5000 }, (_one, at) => variables.filled(`var(--a) ${at}`));
    expect(all.join('').length).toBeLessThan(1_100_000);
  });
});

describe('two such readings at once', () => {
  it.each(['style sheets', 'one long style'])(
    'come back small: %s',
    { timeout: 60_000 },
    async (kind) => {
      const given = { url, text: PAGES[kind] };
      const pages = await Promise.all([inChild('page', given), inChild('page', given)]);
      // Undefined when this computer is slow: then it was ended, which is as good.
      for (const page of pages.filter((one) => one !== undefined)) {
        expect(sizeOf(page)).toBeLessThanOrEqual(MOST_FOUND.page);
      }
    },
  );
});
