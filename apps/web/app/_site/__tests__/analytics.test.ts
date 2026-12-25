// @vitest-environment node
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as docs } from '../../docs/[[...guide]]/route';
import { GET as count } from '../../assets/site/count/route';
import { frontPage } from '../front-page';

const SIGN_UP_OPEN = { ok: true, data: { enabled: true, passwordRequired: false } };
vi.mock('../../_api/company-sign-up', () => ({ signUpStatus: async () => SIGN_UP_OPEN }));

const ID = 'G-EXAMPLE123';
const SCRIPT = '<script src="/assets/site/visit.js" defer></script>';
const guide = (...path: string[]) =>
  docs(new Request('https://learn.example.org/docs'), {
    params: Promise.resolve({ guide: path }),
  });
const policy = (response: Response) => response.headers.get('content-security-policy');
const turnOn = (id = ID) => vi.stubEnv('SITE_ANALYTICS_GOOGLE_ID', id);

beforeEach(() => {
  vi.stubEnv('LMS_FRONT_PAGE', 'true');
  vi.stubEnv('LMS_WEB_URL', 'https://learn.example.org');
  vi.stubEnv('LMS_NAME', 'Example');
  vi.stubEnv('SITE_ANALYTICS_GOOGLE_ID', undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('off, as by default', () => {
  it('leaves nothing in the HTML, and the policy as it was', async () => {
    for (const page of [await frontPage(), await guide(), await guide('courses')]) {
      expect(policy(page)).toBe(
        "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      );
      expect(await page.text()).not.toMatch(/visit\.js|googletagmanager|google-analytics/);
    }
  });

  it('has no frame', () => {
    expect(count().status).toBe(404);
  });

  it.each(['UA-12345-1', 'g-example123', 'G-', 'G-EXAMPLE123"><script>', 'GTM-ABC123'])(
    'does not use %s, which is not an ID',
    async (id) => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      turnOn(id);
      expect(count().status).toBe(404);
      expect(await (await frontPage()).text()).not.toContain('visit.js');
      expect(log.mock.calls.flat().join()).not.toContain(id);
    },
  );
});

describe('on', () => {
  beforeEach(() => void turnOn());

  it('counts the front page and the docs, whose own policy still lets no other site in', async () => {
    for (const page of [await frontPage(), await guide(), await guide('courses')]) {
      expect(policy(page)).toMatch(/^default-src 'self'; /);
      expect(policy(page)).not.toContain('google');
      expect(await page.text()).toContain(SCRIPT);
    }
  });

  it('does not count an address without a page, or the text of a guide', async () => {
    expect(await (await guide('ria@example.org')).text()).not.toContain('visit.js');
    expect(await (await guide('courses.md')).text()).not.toContain('visit.js');
  });

  it('opens three addresses, only in a frame without an origin', async () => {
    const frame = count();
    expect(frame.headers.get('referrer-policy')).toBe('no-referrer');
    expect(policy(frame)!.match(/https:\/\/[^\s;]+/g)).toEqual([
      'https://www.googletagmanager.com',
      'https://www.google-analytics.com',
      'https://region1.google-analytics.com',
    ]);
    expect(policy(frame)).toMatch(/sandbox allow-scripts$/);
    expect(policy(frame)).not.toMatch(/unsafe|allow-same-origin/);
    const html = await frame.text();
    expect(html).toContain(`data-id="${ID}"`);
    expect(html).not.toMatch(/<script(?![^>]* src=)/);
  });
});

type Message = { source: unknown; data: object; origin: string };

/** Runs a file of the page as a browser would, with only what it uses. */
function run(file: string, globals: object): void {
  runInNewContext(readFileSync(`public/assets/site/${file}`, 'utf8'), { URL, ...globals });
}

/** What Google's script is told once the page has sent `messages`. */
function told(...messages: object[]) {
  const origin = 'https://learn.example.org';
  const loaded: string[] = [];
  let listen = (_: Message): void => undefined;
  const parent = {};
  const window: { dataLayer: ArrayLike<unknown>[] } = { dataLayer: [] };
  run('count.js', {
    window,
    parent,
    location: { href: origin + '/assets/site/count' },
    document: {
      currentScript: { dataset: { id: ID, origin, paths: '/ /docs /docs/courses /sign-up' } },
      createElement: () => ({}),
      head: { append: ({ src }: { src: string }) => loaded.push(src) },
    },
    addEventListener: (_: string, on: typeof listen) => void (listen = on),
  });
  listen({ source: {}, origin, data: { visit: '/' } });
  listen({ source: parent, origin: 'https://company.example.org', data: { visit: '/' } });
  messages.forEach((data) => listen({ source: parent, origin, data }));
  const calls = window.dataLayer.map((call): unknown[] => Array.from(call));
  return { calls, loaded };
}

describe('what is sent', () => {
  const visit = '/docs/courses';

  it('denies every consent first, and loads nothing until its own page speaks', () => {
    const { calls, loaded } = told();
    expect(calls[0]!.slice(0, 2)).toEqual(['consent', 'default']);
    const consents = Object.values(calls[0]![2] as Record<string, string>);
    expect(consents).toHaveLength(6);
    expect(new Set(consents)).toEqual(new Set(['denied']));
    expect(loaded).toEqual([]);
  });

  it.each([
    '/admin',
    '/company',
    '/docs/unknown',
    '/sign-up?code=1',
    '/#token',
    '/docs/a@example.org',
  ])('does not load a tracker for %s', (path) => expect(told({ visit: path }).loaded).toEqual([]));

  it('sends a known public path and a fixed title without a referring site', () => {
    const { calls, loaded } = told({ visit }, { visit });
    expect(loaded).toEqual([`https://www.googletagmanager.com/gtag/js?id=${ID}`]);
    expect(calls.filter(([name]) => name === 'config')).toEqual([
      [
        'config',
        ID,
        {
          page_location: 'https://learn.example.org/docs/courses',
          page_title: 'Documentation',
          page_referrer: '',
          allow_google_signals: false,
          allow_ad_personalization_signals: false,
        },
      ],
    ]);
  });

  it('passes on the start of a sign-up, and no other event', () => {
    const event = { event: 'sign_up_started' };
    expect(told({ visit }, event).calls.some(([name]) => name === 'event')).toBe(false);
    const { calls } = told({ visit: '/sign-up' }, event, event, { event: 'else' });
    expect(calls.filter(([name]) => name === 'event')).toEqual([['event', 'sign_up_started']]);
  });

  it('keeps query, fragment, title and referrer away from the frame', () => {
    const tell = vi.fn();
    let load = (): void => undefined;
    const frame = {
      addEventListener: (_: string, on: () => void) => void (load = on),
      contentWindow: { postMessage: tell },
    };
    run('visit.js', {
      location: { pathname: '/docs', search: '?email=ria@example.org', hash: '#x' },
      document: {
        title: 'Docs',
        referrer: 'https://news.example.com/item?id=9',
        createElement: () => frame,
        body: { append: () => load() },
      },
    });
    expect(tell).toHaveBeenCalledExactlyOnceWith({ visit: '/docs' }, '*');
    expect(frame).toMatchObject({
      referrerPolicy: 'no-referrer',
      src: '/assets/site/count',
      sandbox: 'allow-scripts',
    });
  });
});
