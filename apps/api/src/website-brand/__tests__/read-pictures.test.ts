import { WebsitePictures } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { type RunJob } from '../jobs.js';
import { measured } from '../picture-size.js';
import { readBrand } from '../read-brand.js';
import { readPictures, UnreadableWebsite } from '../read-pictures.js';
import { here } from './here.js';
import { jpeg, png, webp } from './pictures.js';
import { TookTooLong } from '../turns.js';
import { websiteWith, type Answers } from './website.js';

const HOME = 'https://plumfield.example/';
const file = (bytes: Buffer | string, type: string) => () =>
  new Response(new Uint8Array(Buffer.from(bytes)), { headers: { 'content-type': type } });

async function pictures(page: string, more: Answers = {}) {
  const { fetch, asked } = websiteWith({ [HOME]: page, ...more });
  const found = WebsitePictures.parse(await readPictures(fetch, new URL(HOME), here));
  return { ...found, asked };
}

describe('how large a picture is', () => {
  it.each([
    ['image/png', png(1600, 900)],
    ['image/jpeg', jpeg(1600, 900)],
    ['image/webp', webp(1600, 900)],
  ])('is read from its first bytes: %s', (contentType, bytes) => {
    expect(measured(bytes)).toEqual({ contentType, width: 1600, height: 900, isGraphic: false });
  });

  it.each([
    ['words', Buffer.from('<html>This is no picture at all</html>')],
    ['a start only', png(1600, 900).subarray(0, 12)],
    [
      'a frame that never comes',
      Buffer.concat([Buffer.from('ffd8ffe00002', 'hex'), Buffer.alloc(60)]),
    ],
  ])('is unknown for %s', (_what, bytes) => {
    expect(measured(bytes)).toBeUndefined();
  });
});

describe('a reading that ran out of time', () => {
  const { fetch } = websiteWith({ [HOME]: '<a href="/about">About us</a>', [`${HOME}about`]: '' });
  const read = (run: RunJob, signal?: AbortSignal) =>
    readPictures(fetch, new URL(HOME), run, signal);

  it('is not taken for a website without pictures', async () => {
    await expect(read(here, AbortSignal.abort())).rejects.toBeInstanceOf(TookTooLong);
    await expect(readBrand(fetch, new URL(HOME), here, AbortSignal.abort())).rejects.toBeInstanceOf(
      TookTooLong,
    );
    expect(await read(here)).toEqual({ logos: [], photos: [] });
  });

  it('is told too when only a second page took too long', async () => {
    const run: RunJob = (job, given) =>
      'url' in given && given.url.endsWith('about')
        ? Promise.reject(new TookTooLong())
        : here(job, given);
    await expect(read(run)).rejects.toBeInstanceOf(TookTooLong);
  });
});

describe('the logo', () => {
  it('is the one at the top of the page, before what else the website names', async () => {
    const { logos } = await pictures(
      `<link rel="apple-touch-icon" href="/icon.png">
       <script type="application/ld+json">{"logo":{"@type":"ImageObject","url":"https:\\/\\/plumfield.example\\/said.png"}}</script>
       <header><a href="/"><img src="/top.png"></a></header>
       <footer><img class="logo" src="/partner-logo.png"></footer>`,
      {
        [`${HOME}icon.png`]: file(png(180, 180), 'image/png'),
        [`${HOME}said.png`]: file(png(400, 100), 'image/png'),
        [`${HOME}top.png`]: file(png(300, 80), 'image/png'),
      },
    );
    const sizes = logos.map(({ data }) => measured(Buffer.from(data, 'base64'))?.width);
    expect(sizes).toEqual([300, 400, 180]);
  });

  it('is the picture that leads home, before other icons at the top', async () => {
    const drawing = (d: string) => `<svg viewBox="0 0 9 3"><path d="${d}"/></svg>`;
    const { logos } = await pictures(
      `<header><ul class="brand-menu"><li>${drawing('M1 1h2')}</li></ul>
       <ul><li><a href="/en-us">English ${drawing('M2 2h2')}</a></li></ul>
       <a href="/" class="logo">${drawing('M0 0h9')}</a></header>`,
    );
    const texts = logos.map(({ data }) => Buffer.from(data, 'base64').toString());
    const starts = texts.map((text) => /d="(\w+)/.exec(text)?.[1]);
    expect(starts).toEqual(['M0', 'M2', 'M1']);
  });

  it('skips controls inside a brand header but keeps a home link and a named logo', async () => {
    const icon = (id: string) =>
      '<svg id="' + id + '" viewBox="0 0 16 16"><circle fill="#1234bb" r="4"/></svg>';
    const { logos } = await pictures(
      `<header class="brand-bar">
        <button>${icon('arrow')}</button>
        <form role="search">${icon('glass')}</form>
        <form><label><input type="search"></label>${icon('lens')}</form>
        <a href="#" aria-label="Menu">${icon('bars')}</a>
        <a href="/login">${icon('person')}</a>
        <a href="/bag">${icon('bag')}<span>Cart</span></a>
        <a href="/" aria-label="Account">${icon('home')}</a>
        <button>${icon('logo')}</button>
      </header>`,
    );
    const drawings = logos.map(({ data }) => Buffer.from(data, 'base64').toString());
    expect(drawings).toEqual([
      expect.stringContaining('id="home"'),
      expect.stringContaining('id="logo"'),
    ]);
  });

  it('takes one place when the page shows it twice', async () => {
    const top = '<a href="/"><img src="/top.png"></a>';
    const { logos, asked } = await pictures(
      `<header>${top}</header><nav>${top}${top}${top}<img class="logo" src="/other.png"></nav>`,
      {
        [`${HOME}top.png`]: file(png(300, 80), 'image/png'),
        [`${HOME}other.png`]: file(png(200, 80), 'image/png'),
      },
    );
    const sizes = logos.map(({ data }) => measured(Buffer.from(data, 'base64'))?.width);
    expect(sizes).toEqual([300, 200]);
    expect(asked.filter((one) => one === `${HOME}top.png`)).toHaveLength(1);
  });

  it('can be a drawing in the page or in a file, made anew from its shapes', async () => {
    const drawing = (id: string) =>
      `<svg id="${id}" viewBox="0 0 9 3" onload="alert(1)"><path d="M0 0h9"/><script>alert(1)</script></svg>`;
    const { logos } = await pictures(
      `<nav><a class="brand" href="/home">${drawing('one')}</a><a href="/"><img src="/two.svg"></a></nav>`,
      { [`${HOME}two.svg`]: file(drawing('two'), 'image/svg+xml') },
    );
    const texts = logos.map(({ data }) => Buffer.from(data, 'base64').toString());
    expect(logos.map(({ contentType }) => contentType)).toEqual(['image/svg+xml', 'image/svg+xml']);
    expect(texts[0]).toContain('id="two"');
    expect(texts[1]).toContain('id="one"');
    expect(texts.join('')).not.toContain('alert');
  });

  it('is not a tiny icon', async () => {
    const page = '<header><img class="logo" src="/a.png"></header>';
    const { logos } = await pictures(page, { [`${HOME}a.png`]: file(png(16, 16), 'image/png') });
    expect(logos).toEqual([]);
  });
});

describe('the website tab icon', () => {
  it('requires a declared square of at least 32px and reads each address once', async () => {
    const { icon, asked } = await pictures(
      '<header><img class="logo" src="/logo"></header><link rel="icon" href="tiny"><link rel="icon" href="wide"><link rel="apple-touch-icon" href="right">',
      {
        [HOME + 'logo']: file(png(128, 128), 'image/png'),
        [HOME + 'tiny']: file(png(31, 31), 'image/png'),
        [HOME + 'wide']: file(webp(48, 45), 'image/webp'),
        [HOME + 'right']: file(png(32, 32), 'image/png'),
      },
    );
    expect(icon).toEqual({ contentType: 'image/png', data: png(32, 32).toString('base64') });
    expect(asked).toHaveLength(5);
  });
  it('reserves a read for a clean drawing within the four-logo budget', async () => {
    const { icon, asked } = await pictures(
      '<header>' +
        [1, 2, 3, 4].map((i) => '<img class="logo" src="/' + i + '">').join('') +
        '</header><link rel="shortcut icon" href="/mark.svg">',
      {
        [HOME + 'mark.svg']: file(
          '<svg viewBox="0 0 64 64" onload="alert(1)"><circle r="20"/></svg>',
          'image/svg+xml',
        ),
      },
    );
    expect(asked).toHaveLength(5);
    expect(icon?.contentType).toBe('image/svg+xml');
    expect(Buffer.from(icon?.data ?? '', 'base64').toString()).not.toContain('alert');
  });
  it('does not use an ordinary square logo or a non-square drawing', async () => {
    const { icon } = await pictures(
      '<header><img class="logo" src="/logo"></header><link rel="icon" href="/wide.svg">',
      {
        [HOME + 'logo']: file(png(64, 64), 'image/png'),
        [HOME + 'wide.svg']: file(
          '<svg viewBox="0 0 90 60"><path d="M0 0"/></svg>',
          'image/svg+xml',
        ),
      },
    );
    expect(icon).toBeUndefined();
  });
});

describe('the photos', () => {
  it('are the large wide ones, at a size that fits a screen', async () => {
    const { photos, asked } = await pictures(
      `<main><img srcset="/s.jpg 400w, /m.jpg 1700w, /l.jpg 4000w" src="/s.jpg">
       <img src="/tall.jpg"><img src="/strip.jpg"><img src="/icon.png" width="24"><img src="/map.svg"></main>`,
      {
        [`${HOME}m.jpg`]: file(jpeg(1700, 1000), 'image/jpeg'),
        [`${HOME}tall.jpg`]: file(jpeg(1000, 1600), 'image/jpeg'),
        [`${HOME}strip.jpg`]: file(jpeg(2000, 300), 'image/jpeg'),
      },
    );
    expect(photos.map(({ width }) => width)).toEqual([1700]);
    expect(asked).not.toContain(`${HOME}l.jpg`);
    expect(asked).not.toContain(`${HOME}icon.png`);
    expect(asked).not.toContain(`${HOME}map.svg`);
  });

  it.each([
    ['100%', [1600]],
    ['1600px', [1600]],
    ['240', []],
    ['240px', []],
  ])('are asked for by the width they say: %s', async (width, widths) => {
    const { photos } = await pictures(`<img src="/a.jpg" width="${width}">`, {
      [`${HOME}a.jpg`]: file(jpeg(1600, 900), 'image/jpeg'),
    });
    expect(photos.map((photo) => photo.width)).toEqual(widths);
  });

  it('also come from a page about the company, but never from another website', async () => {
    const { photos, asked } = await pictures(
      `<a href="/about-us?from=home">About</a><a href="https://other.example/about">Them</a>
       <img src="/a.jpg">`,
      {
        [`${HOME}a.jpg`]: file(jpeg(1500, 900), 'image/jpeg'),
        [`${HOME}about-us`]: '<img src="/b.webp">',
        [`${HOME}b.webp`]: file(webp(1400, 900), 'image/webp'),
      },
    );
    expect(photos.map(({ width }) => width)).toEqual([1500, 1400]);
    expect(asked).not.toContain('https://other.example/about');
  });

  it.each([
    ['is not what it says', file('<html>'.repeat(20), 'image/jpeg')],
    ['is too heavy', file(Buffer.concat([jpeg(1600, 900), Buffer.alloc(2 ** 20)]), 'image/jpeg')],
    ['would fill the memory', file(png(30_000, 20_000), 'image/png')],
    ['has see-through parts', file(png(1600, 900, 6), 'image/png')],
    ['is one plain color', file(jpeg(1600, 900).subarray(0, 9000), 'image/jpeg')],
    ['is a drawing', file('<svg viewBox="0 0 9 9"><path d="M0 0"/></svg>', 'image/svg+xml')],
  ])('leave out one that %s', async (_why, answer) => {
    const { photos } = await pictures('<img src="/a.jpg">', { [`${HOME}a.jpg`]: answer });
    expect(photos).toEqual([]);
  });

  it('are not asked for without end', async () => {
    const page = Array.from({ length: 300 }, (_one, at) => `<img src="/${at}.jpg">`).join('');
    const { photos, asked } = await pictures(page);
    expect(photos).toEqual([]);
    expect(asked.length).toBeLessThan(25);
  });
});

it('tells an unreadable site from a page without pictures', async () => {
  const { fetch } = websiteWith({});
  await expect(readPictures(fetch, new URL(HOME), here)).rejects.toBeInstanceOf(UnreadableWebsite);
});

it.each(['shortcut icon', 'mask-icon', 'icon'])('accepts %s as a fallback logo', async (rel) => {
  const { logos } = await pictures('<link rel="' + rel + '" href="/symbol.svg">', {
    [HOME + 'symbol.svg']: file('<svg viewBox="0 0 10 10"><circle r="4"/></svg>', 'image/svg+xml'),
  });
  expect(logos).toHaveLength(1);
});
