import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { callApi } from '../../../_api/call';
import { currentTheme } from '../current';
import { KeepTheme } from '../kept-theme';
import { KEPT_THEME_COOKIE } from '../kept-theme-cookie';

vi.mock('../../../_api/call', () => ({ callApi: vi.fn() }));
// What the browser holds is what the server is sent.
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => {
      const pair = document.cookie.split('; ').find((each) => each.startsWith(`${name}=`));
      return pair && { name, value: pair.slice(name.length + 1) };
    },
  }),
}));

const PICTURES = { logo: null, background: null, signIn: null, icon: null, adminHome: null };
const answer = (theme: 'paper' | 'studio' | null) =>
  vi.mocked(callApi).mockResolvedValue({ ok: true, data: { look: null, ...PICTURES, theme } });
const noAnswer = () =>
  vi
    .mocked(callApi)
    .mockResolvedValue({ ok: false, failure: { code: 'unreachable', status: 0, requestId: null } });
const shownId = async () => (await currentTheme()).id;

beforeEach(() => vi.stubEnv('LEARNER_THEME', ''));
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  document.cookie = `${KEPT_THEME_COOKIE}=; Path=/; Max-Age=0`;
});

it('keeps the theme on the screen when the brand cannot be read', async () => {
  answer('studio');
  render(<KeepTheme id={await shownId()} />);
  noAnswer();
  expect(await shownId()).toBe('studio');
});

it('follows the brand again as soon as it can be read, also when none is picked', async () => {
  render(<KeepTheme id="studio" />);
  answer('paper');
  expect(await shownId()).toBe('paper');
  answer(null);
  expect(await shownId()).toBe('atlas');
});

it('gives the default to those who never picked, also where the browser kept another one', async () => {
  render(<KeepTheme id="paper" />);
  answer(null);
  expect(await shownId()).toBe('atlas');
  render(<KeepTheme id={await shownId()} />);
  noAnswer();
  expect(await shownId()).toBe('atlas');
});

it('lets the install say another default, and a picked theme win over both', async () => {
  vi.stubEnv('LEARNER_THEME', 'paper');
  answer(null);
  expect(await shownId()).toBe('paper');
  answer('studio');
  expect(await shownId()).toBe('studio');
});

it('gives the theme of the install on a first visit, or for a theme that is gone', async () => {
  vi.stubEnv('LEARNER_THEME', 'studio');
  noAnswer();
  expect(await shownId()).toBe('studio');
  document.cookie = `${KEPT_THEME_COOKIE}=gone; Path=/`;
  expect(await shownId()).toBe('studio');
});
