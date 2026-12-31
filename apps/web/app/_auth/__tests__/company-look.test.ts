import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

/** The script of Keycloak's theme, which has no tests of its own with a page to draw in. */
const THEME = join(import.meta.dirname, '../../../../../deploy/keycloak/themes/open-lms/login');
const SCRIPT = readFileSync(`${THEME}/resources/js/company-look.js`, 'utf8');

const WEB = 'https://lms.example.org';
const FIRST = '/realms/lms/protocol/openid-connect/auth';
const NEXT = '/realms/lms/login-actions/authenticate?execution=1';
const LOOK = {
  name: 'North <b>School</b>',
  line: 'Your courses and practice in one place',
  logo: '/learner-api/companies/north-1/logo?v=1',
  photo: '/learner-api/companies/north-1/sign-in?v=1',
  colors: { main: '#C8102E', accent: '#A00D25', page: '#FDF3F4' },
};
const send = vi.fn<typeof fetch>();
const root = document.documentElement;
const find = (selector: string) => document.querySelector(selector);

/** Opens a page of Keycloak's: its script first, as in the head, then the rest of the page. */
async function open(address: string, install = '', web: string | null = WEB) {
  root.removeAttribute('class');
  root.removeAttribute('style');
  window.history.replaceState(null, '', address);
  document.title = 'Sign in to Example LMS';
  document.body.innerHTML = `
    <div id="kc-header-wrapper"><div><b><img src="own.png" alt="Example LMS"></b>
      <p>Welcome back</p><p>Courses, people and results in one place</p></div></div>
    <div id="lms-icon" hidden data-icon="${install}"></div>
    ${web === null ? '' : `<div id="lms-web" hidden data-url="${web}" data-name="Example LMS"></div>`}`;
  const ready: (() => Promise<void>)[] = [];
  const listen = vi
    .spyOn(document, 'addEventListener')
    .mockImplementation((_, listener) => void ready.push(listener as () => Promise<void>));
  // In a function, so that a second page can declare the same names.
  new Function(SCRIPT)();
  listen.mockRestore();
  const waited = root.classList.contains('lms-company-waiting');
  await Promise.all(ready.map((listener) => listener()));
  expect(root.classList.contains('lms-company-waiting')).toBe(false);
  return waited;
}

const isOwnLook = () =>
  find('#kc-header-wrapper img')?.getAttribute('alt') === 'Example LMS' &&
  document.title === 'Sign in to Example LMS' &&
  root.getAttribute('style') === null;

beforeEach(() => {
  sessionStorage.clear();
  send.mockReset().mockImplementation(async () => Response.json(LOOK));
  vi.stubGlobal('fetch', send);
});
afterEach(() => {
  vi.unstubAllGlobals();
  document.querySelectorAll('link[rel="icon"]').forEach((link) => link.remove());
});

it('shows the company on the first page and on every step after it', async () => {
  for (const address of [`${FIRST}?lms_company=north-1`, NEXT, NEXT]) {
    expect(await open(address)).toBe(true);
    // The later steps have it from the first.
    expect(send).toHaveBeenCalledTimes(1);
    expect(String(send.mock.lastCall?.[0])).toBe(`${WEB}/learner-api/companies/north-1/look`);
    const logo = find('#kc-header-wrapper b > img');
    expect(logo?.getAttribute('src')).toBe(WEB + LOOK.logo);
    expect(logo?.getAttribute('alt')).toBe(LOOK.name);
    // Words, never markup.
    expect(find('#kc-header-wrapper b > span')?.textContent).toBe(LOOK.name);
    expect(find('#kc-header-wrapper p:first-of-type')?.textContent).toBe('Welcome back');
    expect(find('#kc-header-wrapper p:last-of-type')?.textContent).toBe(LOOK.line);
    expect(document.title).toBe(`Sign in to ${LOOK.name}`);
    expect(root.style.getPropertyValue('--lms-teal')).toBe('#C8102E');
    expect(root.style.getPropertyValue('--lms-photo')).toBe(`url("${WEB}${LOOK.photo}")`);
  }
});

/** What a page shows that is a step of nobody's sign-in at the LMS, such as Keycloak's sign-out. */
it('leaves a page alone that does not say where the LMS is', async () => {
  await open(`${FIRST}?lms_company=north-1`);
  await open(NEXT, '', null);
  expect(isOwnLook()).toBe(true);
  expect(root.className).toBe('');
  expect(send).toHaveBeenCalledTimes(1);
});

it.each([
  ['of another company', { company: 'south-1', web: WEB, look: { ...LOOK, name: 'South' } }],
  ['of another LMS', { company: 'north-1', web: 'https://old.example.org', look: LOOK }],
  ['that is not whole', { company: 'north-1', web: WEB }],
])('asks again instead of using a kept look %s', async (_, seen) => {
  await open(`${FIRST}?lms_company=north-1`);
  sessionStorage.setItem('lms_company_look', JSON.stringify(seen));
  await open(NEXT);
  expect(send).toHaveBeenCalledTimes(2);
  expect(find('#kc-header-wrapper b > span')?.textContent).toBe(LOOK.name);
});

it('shows the page when a kept photo has an address that makes no sense', async () => {
  await open(`${FIRST}?lms_company=north-1`);
  const look = { ...LOOK, photo: 'https://' };
  sessionStorage.setItem(
    'lms_company_look',
    JSON.stringify({ company: 'north-1', web: WEB, look }),
  );
  expect(await open(NEXT)).toBe(true);
});

it('asks again for a new sign-in in the same tab', async () => {
  await open(`${FIRST}?lms_company=north-1`);
  send.mockResolvedValue(Response.json({ ...LOOK, name: 'North College' }));
  await open(`${FIRST}?lms_company=north-1`);
  expect(find('#kc-header-wrapper b > span')?.textContent).toBe('North College');
});

it('writes the name alone for a company without a logo, colors or photo', async () => {
  send.mockResolvedValue(Response.json({ ...LOOK, logo: null, photo: null, colors: null }));
  await open(`${FIRST}?lms_company=north-1`);
  expect(find('#kc-header-wrapper b')?.innerHTML).not.toContain('<img');
  expect(find('#kc-header-wrapper b > span')?.hasAttribute('aria-hidden')).toBe(false);
  expect(root.getAttribute('style')).toBeNull();
});

it('forgets the company when the next sign-in in this tab is not from its page', async () => {
  await open(`${FIRST}?lms_company=north-1`);
  send.mockClear();
  for (const address of [FIRST, NEXT]) {
    expect(await open(address)).toBe(false);
    expect(isOwnLook()).toBe(true);
  }
  expect(send).not.toHaveBeenCalled();
});

it.each([
  ['the LMS does not answer', () => Promise.reject(new TypeError('offline'))],
  ['there is no such company', async () => Response.json({}, { status: 404 })],
])('keeps the look of the install when %s', async (_, answer) => {
  send.mockImplementation(answer);
  await open(`${FIRST}?lms_company=north-1`);
  expect(isOwnLook()).toBe(true);
});

it('asks nobody but the LMS that Keycloak itself knows', async () => {
  await open(`${FIRST}?lms_company=${encodeURIComponent('//evil.example/x')}`);
  expect(new URL(String(send.mock.lastCall?.[0])).origin).toBe(WEB);
});

function watchIcons() {
  const pending: HTMLImageElement[] = [];
  vi.stubGlobal(
    'Image',
    class extends Image {
      constructor() {
        super();
        pending.push(this);
      }
    },
  );
  const load = (at: number, width = 64, height = 64) => {
    const image = pending[at]!;
    Object.defineProperties(image, {
      naturalWidth: { value: width },
      naturalHeight: { value: height },
    });
    image.dispatchEvent(new Event('load'));
  };
  const href = () => find('link[rel="icon"]')?.getAttribute('href');
  return { pending, load, href };
}

it('keeps an existing icon until the company icon loads and ignores late installation images', async () => {
  const { load, href } = watchIcons();
  document.head.insertAdjacentHTML(
    'beforeend',
    '<link rel="icon" href="/old.ico" type="image/x-icon">',
  );
  send.mockResolvedValue(Response.json({ ...LOOK, icon: '/own.png' }));
  await open(FIRST + '?lms_company=north-1', '/install.png');
  expect(href()).toBe('/old.ico');
  load(1);
  load(0);
  expect(href()).toBe(WEB + '/own.png');
  expect(find('link[rel="icon"]')?.hasAttribute('type')).toBe(false);
});

it.each([
  [64, 64, LOOK.logo],
  [128, 32, '/install.png'],
  [32, 120, '/install.png'],
] as const)('checks the logo shape (%i x %i)', async (width, height, result) => {
  const { load, href } = watchIcons();
  await open(FIRST + '?lms_company=north-1', '/install.png');
  load(0);
  load(1, width, height);
  expect(href()).toBe(WEB + result);
});

it('uses safe installation icons without a company and leaves the link alone on error', async () => {
  const { pending, load, href } = watchIcons();
  await open(FIRST, '//elsewhere.example/bad');
  expect(pending).toHaveLength(0);
  await open(FIRST, 'https://assets.example.org/mark.svg');
  load(0);
  expect(href()).toBe('https://assets.example.org/mark.svg');
  await open(FIRST, '/broken.png');
  pending[1]?.dispatchEvent(new Event('error'));
  expect(href()).toBe('https://assets.example.org/mark.svg');
});
