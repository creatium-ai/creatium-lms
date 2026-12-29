import { describe, expect, it } from 'vitest';
import { readBrand } from '../read-brand.js';
import { here } from './here.js';
import { movedTo, websiteWith, type Answers } from './website.js';

const HOME = 'https://plumfield.example/';
const read = (answers: Answers) => readBrand(websiteWith(answers).fetch, new URL(HOME), here);
const withStyle = (css: string, head = '') =>
  read({ [HOME]: `<html><head>${head}<style>${css}</style></head><body></body></html>` });
const colorsFrom = async (css: string, head?: string) => (await withStyle(css, head))?.colors;

describe('a website with a design of its own', () => {
  const SHEET = `
    @font-face { font-family: "Brand Serif"; src: url(brand.woff2) }
    :root { --brand-color: #6b2d6b; --color-secondary: #f2a48c; --body: "Work Sans", sans-serif }
    body { background: #fbf6f8; color: #2a1c2a; font-family: var(--body) }
    h1, h2 { font-family: "Brand Serif", Georgia, serif }
    .btn-primary { background: var(--brand-color); border-radius: 8px }
    .badge { background: #2f7f6f }  .tag { background: #2f7f6f }
    .alert-error { background: #d00000 } .alert-error:hover { background: #d00000 }
    .card { background: #ffffff }`;

  it('is read from the sheet the page links', async () => {
    const brand = await read({
      [HOME]: '<link rel="stylesheet" href="/site.css"><h1>Plumfield</h1>',
      [`${HOME}site.css`]: `${SHEET} .x { background: #2f7f6f } ${'.y { color: #2f7f6f }'.repeat(9)}`,
    });
    expect(brand).toEqual({
      colors: {
        main: '#6B2D6B',
        second: '#F2A48C',
        accent: '#2F7F6F',
        page: '#FBF6F8',
        card: '#FFFFFF',
        text: '#2A1C2A',
      },
      strongest: ['#6B2D6B', '#F2A48C', '#2F7F6F'],
      headingFont: { font: 'Source Serif 4', isSame: false },
      bodyFont: { font: 'Work Sans', isSame: true },
      corners: 'soft',
    });
  });
});

describe('the main color', () => {
  it.each([
    ['a hex code', '#6b2d6b'],
    ['numbers', 'rgb(107, 45, 107)'],
    ['a variable that names another', 'var(--deep)'],
    ['bare numbers for hsl()', '300 40.8% 29.8%'],
  ])('can be written as %s', async (_how, value) => {
    const colors = await colorsFrom(`:root { --deep: #6b2d6b; --primary: ${value} }`);
    expect(colors?.main).toBe('#6B2D6B');
  });

  it.each(['--brand-pink', '--primary-button', '--brand'])('can be named %s', async (name) => {
    const colors = await colorsFrom(`:root { ${name}: #6b2d6b; --primary-hover: #0a7d55 }`);
    expect(colors?.main).toBe('#6B2D6B');
  });

  it.each(['--brand-ink', '--primary-on', '--brand-hover'])('is not %s', async (name) => {
    expect(await colorsFrom(`:root { ${name}: #6b2d6b }`)).toBeUndefined();
  });

  it('can be written in the oklch space', async () => {
    const colors = await colorsFrom(':root { --primary: oklch(0.6279 0.2577 29.23) }');
    expect(colors?.main).toMatch(/^#F[EF]000[0-3]$/);
  });

  it('is the theme color when nothing else says more', async () => {
    const head = '<meta name="theme-color" content="#0a7d55">';
    expect((await colorsFrom('p { margin: 0 }', head))?.main).toBe('#0A7D55');
  });

  it('is the one of the buttons when no variable is named', async () => {
    const css =
      '.btn { background: #0a7d55 } .btn-big { background: #0a7d55 } i { color: #cc0044 }';
    expect((await colorsFrom(css))?.main).toBe('#0A7D55');
  });

  it('is the dark one of the buttons for a black and white brand', async () => {
    const css = 'button { background: #111111 } body { background: #fff; color: #111 }';
    expect(await colorsFrom(css)).toMatchObject({ main: '#111111', second: null, accent: null });
  });

  it('is a second color only when that one says far more', async () => {
    const buttons = '.btn { background: #0a7d55 }'.repeat(4);
    const css = `:root { --accent: #0a7d55 } ${buttons} .hero { background: #cc0044 }`;
    expect((await colorsFrom(css))?.main).toBe('#0A7D55');
  });

  it('is never one of a tool, a state or a message', async () => {
    const css = `:root { --wp--preset--color--vivid-red: #cf2e2e; --primary-hover: #cc0044;
      --brand-danger: #dd0000; --primary: #0a7d55 }
      #onetrust-banner .btn { background: #cc0044 } .error { color: #dd0000 }`;
    expect(await colorsFrom(css)).toMatchObject({ main: '#0A7D55', second: null });
  });

  it('is not taken from a dark scheme, a printed page or a comment', async () => {
    const css = `:root { --primary: #0a7d55 } /* :root { --primary: #cc0044 } */
      @media (prefers-color-scheme: dark) { :root { --primary: #cc0044 } }
      @media print { :root { --primary: #cc0044 } }`;
    expect((await colorsFrom(css))?.main).toBe('#0A7D55');
  });
});

describe('the second color', () => {
  it('is rather a full color than a pale ground', async () => {
    const css = `:root { --primary: #0a7d55 } .a { background: #cfe8ff } .b { background: #cc7700 }`;
    const often = `${'.a { background: #cfe8ff }'.repeat(20)}${'.b { background: #cc7700 }'.repeat(12)}`;
    expect((await colorsFrom(css + often))?.second).toBe('#CC7700');
  });
});

describe('a color that comes with Bootstrap', () => {
  const BLUE = '.btn-primary { background: #0d6efd } a { color: #0d6efd }';

  it('is not the second one, and can still be picked', async () => {
    const brand = await withStyle(`:root { --brand: #7a1f2b } ${BLUE}`);
    expect(brand?.colors).toMatchObject({ main: '#7A1F2B', second: null, accent: null });
    expect(brand?.strongest).toEqual(['#7A1F2B', '#0D6EFD']);
  });

  it('leaves its place to a color of the website', async () => {
    const css = `:root { --brand: #7a1f2b } ${BLUE} .cta { background: #0a7d55 }`;
    expect(await colorsFrom(css)).toMatchObject({ second: '#0A7D55', accent: null });
  });

  it('is the second one when the website says so, and the main one when nothing says more', async () => {
    const named = `:root { --brand: #7a1f2b; --secondary: #0d6efd } ${BLUE}`;
    expect((await colorsFrom(named))?.second).toBe('#0D6EFD');
    expect((await colorsFrom(BLUE))?.main).toBe('#0D6EFD');
  });
});

describe('the strongest colors', () => {
  it('offers faint evidence as a choice without setting the main color', async () => {
    const brand = await withStyle('.tag{color:#f26d1e}.badge{color:#f26d1e}');
    expect(brand?.colors.main).toBeNull();
    expect(brand?.strongest).toEqual(['#F26D1E']);
  });

  it('are at most six clearly different ones, with a dark button among them', async () => {
    const often = (color: string) => `.x { background: ${color} }`.repeat(12);
    const many = ['#cc7700', '#7a9900', '#0a7d99', '#4433bb', '#bb33aa', '#cc0044'].map(often);
    const css = `:root { --primary: #0a7d55 } button { background: #111111 } ${many.join('')}`;
    const found = await withStyle(`${css}${often('#0b7f57')}`);
    expect(found?.strongest).toHaveLength(6);
    expect(found?.strongest).toEqual(expect.arrayContaining(['#0A7D55', '#111111']));
    expect(found?.strongest).not.toContain('#0B7F57');
  });
});

describe('the words', () => {
  it('are left out when they do not read on the page', async () => {
    const colors = await colorsFrom(
      ':root { --primary: #0a7d55 } body { background: #ffffff; color: #cccccc }',
    );
    expect(colors).toMatchObject({ page: '#FFFFFF', text: null });
  });
});

describe('the words on a page', () => {
  it.each([
    ['linear-gradient(120deg, #111111, rgb(30 30 60))', null],
    ['linear-gradient(120deg, #ffffff, #111111)', null],
    ['linear-gradient(120deg, #ffffff, #f4f0ff)', '#222222'],
  ])('are compared with all of %s', async (ground, text) => {
    const css = `:root { --primary: #0a7d55 } body { background: ${ground}; color: #222 }`;
    expect(await colorsFrom(css)).toMatchObject({ page: null, text });
  });
});

describe('white words on a dark gradient', () => {
  it.each(['background: #fff; ', ''])('are left out, for the page is white (%s)', async (plain) => {
    const ground = `${plain}background: linear-gradient(#111, #222)`;
    const css = `:root { --primary: #0a7d55 } body { ${ground}; color: #fff }`;
    expect(await colorsFrom(css)).toMatchObject({ text: null });
  });
});

describe('fonts', () => {
  it.each([
    ['body { font: 400 1rem/1.5 "Open Sans", sans-serif }', 'Open Sans', true],
    ['body { font-family: __Inter_a1b2c3, sans-serif }', 'Inter', true],
    ['body { font-family: "House Grotesk", sans-serif }', 'Inter', false],
    ['body { font-family: "House Text", serif }', 'Source Serif 4', false],
  ])('%s', async (css, font, isSame) => {
    expect((await withStyle(css))?.bodyFont).toEqual({ font, isSame });
  });

  it('are none for the fonts of the computer and for icons', async () => {
    const css = `:root { --primary: #0a7d55 } body { font-family: system-ui, Roboto, sans-serif }
      h1 { font-family: "House Icons" }`;
    expect(await withStyle(css)).toMatchObject({ headingFont: null, bodyFont: null });
  });
});

describe('corners', () => {
  it.each([
    ['0', 'square'],
    ['0.5rem', 'soft'],
    ['999px', 'round'],
  ])('%s is %s', async (radius, shape) => {
    const css = `:root { --primary: #0a7d55; --r: ${radius} } .btn { border-radius: var(--r) }`;
    expect((await withStyle(css))?.corners).toBe(shape);
  });
});

describe('a website that shows nothing', () => {
  it.each<[string, Answers]>([
    ['is not there', {}],
    ['has no style', { [HOME]: '<h1>Hello</h1>' }],
    ['refuses', { [HOME]: () => new Response('no', { status: 403 }) }],
    [
      'answers something else',
      { [HOME]: () => new Response('{}', { headers: { 'content-type': 'application/json' } }) },
    ],
  ])('%s', async (_why, answers) => {
    await expect(read(answers)).resolves.toBeNull();
  });
});

describe('what is asked for', () => {
  const CSS = ':root { --primary: #0a7d55 }';

  it('follows a redirect to another website', async () => {
    const www = 'https://www.plumfield.example/';
    const { fetch } = websiteWith({ [HOME]: movedTo(www), [www]: `<style>${CSS}</style>` });
    expect((await readBrand(fetch, new URL(HOME), here))?.colors.main).toBe('#0A7D55');
  });

  it.each([
    'http://plumfield.example/',
    'https://127.0.0.1/',
    'https://[::1]/',
    'https://localhost/',
    'https://plumfield.example:8443/',
    'https://user:word@plumfield.example/',
    'file:///etc/passwd',
  ])('never follows one to %s', async (location) => {
    const { fetch, asked } = websiteWith({ [HOME]: movedTo(location), [location]: '<p>' });
    await expect(readBrand(fetch, new URL(HOME), here)).resolves.toBeNull();
    expect(asked).toEqual([HOME]);
  });

  it('stops after a few redirects', async () => {
    const { fetch, asked } = websiteWith({ [HOME]: movedTo(HOME) });
    await expect(readBrand(fetch, new URL(HOME), here)).resolves.toBeNull();
    expect(asked).toHaveLength(5);
  });

  it('reads the first few sheets only, and none from a place it may not call', async () => {
    const links = Array.from(
      { length: 30 },
      (_one, at) => `<link rel=stylesheet href="/${at}.css">`,
    );
    const bad = '<link rel=stylesheet href="http://10.0.0.1/a.css">';
    const { fetch, asked } = websiteWith({
      [HOME]: `${bad}${links.join('')}<style>${CSS}</style>`,
    });
    await readBrand(fetch, new URL(HOME), here);
    expect(asked).toHaveLength(8);
    expect(asked).not.toContain('http://10.0.0.1/a.css');
  });
});

describe('a page made to be hard to read', () => {
  it.each([
    ['very deep', '<div>'.repeat(200_000)],
    [
      'a variable that names itself',
      `<style>:root{--z:${'var(--z)'.repeat(120)}}a{${'color:var(--z);'.repeat(60_000)}}</style>`,
    ],
    ['open comments', `<style>${'/*'.repeat(500_000)}</style>`],
    ['open blocks', `<style>${'a{'.repeat(500_000)}</style>`],
    ['one long selector', `<style>${'@media '.repeat(140_000)}{}</style>`],
    ['one long value', `<style>a{color:${'rgb('.repeat(250_000)}}</style>`],
    [
      'variables that grow',
      `<style>:root{${Array.from({ length: 200 }, (_o, n) => `--v${n}:var(--v${n + 1})var(--v${n + 1})`).join(';')}}a{color:var(--v0)}</style>`,
    ],
  ])('%s', { timeout: 10_000 }, async (_what, html) => {
    await expect(read({ [HOME]: html })).resolves.toBeNull();
  });
});

describe('colors of invented sites', () => {
  it.each([
    ['--primary-rgb: 242, 109, 30', '#F26D1E'],
    ['--brand: 242 109 30', '#F26D1E'],
    ['--primary: 30, 100%, 50%', '#FF8000'],
    ['--brand: color(srgb 1 .5 0)', '#FF8000'],
    ['--primary: color(display-p3 1 0 0)', '#FF0000'],
    ['--primary: lab(54.29% 80.81 69.89)', '#FF0000'],
    ['--brand: lch(54.29% 106.84 40.85)', '#FF0000'],
    ['--primary: oklab(62.7955% .22486 .12585)', '#FF0000'],
    ['--brand: oklch(62.7955% 0.25768 0.081205turn)', '#FF0000'],
  ])('recognizes %s', async (declaration, expected) => {
    expect((await colorsFrom(':root {' + declaration + '}'))?.main).toBe(expected);
  });
  it.each(['color(srgb 1 0 0 / 50%)', 'color(unknown 1 0 0)', 'lab(50% 65px 0)', '0 0 0 20px'])(
    'ignores %s',
    async (value) => {
      expect(await withStyle(':root{--brand:' + value + '}')).toBeNull();
    },
  );
  it.each([
    ['.btn-primary, .btn-primary:hover', '#F26D1E'],
    ['.btn:focus, .btn', '#F26D1E'],
    ['.btn:is(.one, .two):hover, .btn:active', '#1234BB'],
    ['.btn:where(.one, .two):focus, .btn:not(.one, .two):hover', '#1234BB'],
    ['.btn[data-name="one,two"]:hover, .btn:visited', '#1234BB'],
  ])('checks each state in %s', async (selectors, main) => {
    const css = selectors + '{background:#f26d1e} a{color:#1234bb}';
    expect((await colorsFrom(css))?.main).toBe(main);
  });
  it('keeps interaction states out of the main color', async () => {
    const css =
      ':root{--brand-hover-bg:#993500;--primary:#f26d1e}' +
      '.btn:hover{background:#993500}'.repeat(6) +
      '.cta:active{background:#993500}';
    expect((await colorsFrom(css))?.main).toBe('#F26D1E');
    expect((await colorsFrom('.btn:hover{background:#904400}.btn{background:#f26d1e}'))?.main).toBe(
      '#F26D1E',
    );
  });
  it('skips a dark scheme and a neutral theme color before a useful one', async () => {
    const meta =
      '<meta name="theme-color" media="(prefers-color-scheme: DARK)" content="#3456ee">' +
      '<meta name="theme-color" content="#fff"><meta name="theme-color" content="#f26d1e">';
    expect((await colorsFrom('', meta))?.main).toBe('#F26D1E');
  });
  it('uses a mask tint when no theme is declared', async () => {
    expect(
      (await colorsFrom('', '<link rel="mask-icon" href="/m.svg" color="#f26d1e">'))?.main,
    ).toBe('#F26D1E');
  });
  const mark =
    '<svg viewBox="0 0 20 20"><path fill="#111" d="M0 0h1"/>' +
    '<circle fill="#3366bb" r="2"/><path style="fill:#f26d1e" d="M2 2h2"/>' +
    '<path stroke="#f26d1e" d="M2 3h2"/></svg>';
  it('uses a mask tint only after the page and logo', async () => {
    const mask = '<link rel="mask-icon" color="#5bbad5">';
    expect((await colorsFrom('.btn{background:#f26d1e}'.repeat(3), mask))?.main).toBe('#F26D1E');
    expect((await colorsFrom('a{color:#1234bb}', mask))?.main).toBe('#1234BB');
    expect(
      (await colorsFrom('', mask + '<header><a href="/">' + mark + '</a></header>'))?.main,
    ).toBe('#F26D1E');
  });
  it('takes the most frequent colorful paint in the home mark, keeping the page font', async () => {
    const header = '<header><a href="/">' + mark + '</a></header>';
    const result = await withStyle('body{font-family:Inter}', header);
    expect(result?.colors.main).toBe('#F26D1E');
    expect(result?.strongest[0]).toBe('#F26D1E');
    expect(result?.bodyFont?.font).toBe('Inter');
    expect((await withStyle('a{color:#1234bb}', header))?.colors.main).toBe('#1234BB');
    expect(await withStyle('', '<footer>' + mark + '</footer>')).toBeNull();
  });
  it('reads the site logo file only as a fallback, with the existing redirect checks', async () => {
    const head = '<header><img class="logo" src="/brand.svg"></header>';
    const url = HOME + 'brand.svg';
    const svg = () => new Response(mark, { headers: { 'Content-Type': 'image/svg+xml' } });
    const site = websiteWith({
      [HOME]: head + '<style>:root{--brand:#1234bb}</style>',
      [url]: svg,
    });
    await readBrand(site.fetch, new URL(HOME), here);
    expect(site.asked).toEqual([HOME]);
    expect((await read({ [HOME]: head, [url]: svg }))?.colors.main).toBe('#F26D1E');
    const bad = websiteWith({ [HOME]: head, [url]: movedTo('https://127.0.0.1/secret') });
    expect(await readBrand(bad.fetch, new URL(HOME), here)).toBeNull();
    expect(bad.asked).toEqual([HOME, url]);
  });
});
