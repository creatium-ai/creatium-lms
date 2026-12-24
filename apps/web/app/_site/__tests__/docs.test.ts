// @vitest-environment node
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as docs } from '../../docs/[[...guide]]/route';
import { GET as installPrompt } from '../../install-prompt.txt/route';
import { GET as guideList } from '../../llms.txt/route';
import { allGuides } from '../docs/library';
import { render } from '../docs/markdown';
import { GUIDE_GROUPS } from '../docs/menu';

const SIGN_UP_OPEN = { ok: true, data: { enabled: true, passwordRequired: false } };
vi.mock('../../_api/company-sign-up', () => ({ signUpStatus: async () => SIGN_UP_OPEN }));

const open = (...guide: string[]) =>
  docs(new Request('https://learn.example.org/docs'), { params: Promise.resolve({ guide }) });

beforeEach(() => {
  vi.stubEnv('LMS_FRONT_PAGE', 'true');
  vi.stubEnv('LMS_WEB_URL', 'https://learn.example.org');
  vi.stubEnv('LMS_NAME', 'Example');
});
afterEach(() => vi.unstubAllEnvs());

describe('the guides', () => {
  it('has every file in the menu, and the other way round', () => {
    const files = readdirSync(join(process.cwd(), 'app', '_site', 'docs', 'guides'));
    const inMenu = GUIDE_GROUPS.flatMap(({ pages }) => pages.map(({ file }) => `${file}.md`));
    expect(files.sort()).toEqual(inMenu.sort());
  });

  it('links only to guides, parts and pictures that exist', async () => {
    const guides = await allGuides();
    const pages = new Map(
      guides.map(({ file, markdown }) => [
        file,
        render(markdown, { to: (name) => `guide:${name}`, logoOf: () => undefined }).html,
      ]),
    );
    const broken = [...pages].flatMap(([file, html]) =>
      [...html.matchAll(/href="guide:([\w-]+)(?:#([\w-]+))?"/g)]
        .filter(([, to, part]) => !pages.get(to!)?.includes(part ? `id="${part}"` : ''))
        .map(([link]) => `${file}: ${link}`),
    );
    expect(broken).toEqual([]);
    const logos = guides.flatMap(({ logo }) => logo ?? []);
    const missing = logos.filter((logo) => !existsSync(`public/assets/site/img/${logo}.svg`));
    expect(missing).toEqual([]);
  });
});

describe('a page of the docs', () => {
  it('shows a guide with its own address and the menu', async () => {
    const response = await open('railway');
    const html = await response.text();
    expect(response.status).toBe(200);
    expect(html).toContain('<title>Railway | Example LMS docs</title>');
    expect(html).toContain('<link rel="canonical" href="https://learn.example.org/docs/railway">');
    expect(html).toContain('<a href="/docs/railway" aria-current="page">Railway</a>');
    expect(html).not.toContain('{{');
  });

  it('starts with the introduction', async () => {
    const html = await (await open()).text();
    expect(html).toContain('<link rel="canonical" href="https://learn.example.org/docs">');
    expect(html).toContain('Search the docs');
  });

  it('gives a guide as text, and what the search box looks through', async () => {
    const text = await open('railway.md');
    expect(text.headers.get('content-type')).toContain('text/markdown');
    expect(await text.text()).toMatch(/^# Railway/);
    const index = (await (await open('search.json')).json()) as { path: string }[];
    expect(index.map(({ path }) => path)).toContain('/docs/railway');
  });

  it.each([
    ['learning-paths', '/docs/courses'],
    ['introduction', '/docs'],
  ])('sends the old address %s on', async (old, now) => {
    await expect(open(old)).rejects.toMatchObject({
      digest: expect.stringContaining(`;${now};308`) as string,
    });
  });

  it.each([
    ['nothing-here'],
    ['constructor'],
    ['nothing-here.md'],
    ['railway', 'more'],
    ['../front-page'],
  ])('answers 404 for %s', async (...path) => expect((await open(...path)).status).toBe(404));
});

describe('for an assistant', () => {
  it('lists the guides, and gives one prompt with all of them', async () => {
    expect(await (await guideList()).text()).toContain(
      '- [Railway](https://learn.example.org/docs/railway.md)',
    );
    expect(await (await installPrompt()).text()).toContain('# Railway');
  });
});

it('is not there while the front page is off', async () => {
  vi.stubEnv('LMS_FRONT_PAGE', 'false');
  await expect(open()).rejects.toThrow(/404/);
  await expect(guideList()).rejects.toThrow(/404/);
});
