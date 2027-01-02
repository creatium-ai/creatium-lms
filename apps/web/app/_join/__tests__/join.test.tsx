import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signedInAs } from '../../../test/me';
import { renderInTheme } from '../../../test/render';
import { loadMe } from '../../_api/me';
import JoinPage from '../../[company]/join/page';

const replace = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', async () => ({
  ...(await import('../../../test/next-navigation')).navigationMock,
  useRouter: () => ({ replace, push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('next/headers', () => ({ headers: async () => new Headers() }));
vi.mock('../../_api/me', () => ({ loadMe: vi.fn() }));

const API = 'https://api.example.org';
const ID = '9d2e15bd-bb7b-45af-a10a-e53458983a3d';
const EMAIL = 'lea@school.example';
const COMPANY = { name: 'Pine School', look: null, logo: null, signIn: null, joining: true };
const send = vi.fn<typeof fetch>();
/** What the API answers to a code. */
let checked: () => Response;
let company: object;

beforeEach(() => {
  vi.stubEnv('COMPANY_ADDRESSES', 'true');
  vi.stubEnv('API_BASE_URL', API);
  vi.stubGlobal('fetch', send);
  vi.mocked(loadMe).mockResolvedValue({ kind: 'signed_out' });
  company = COMPANY;
  checked = () => Response.json({ token: 'their-own-link' });
  send.mockImplementation(async (url) => {
    const path = String(url).replace(API, '');
    if (path === '/join-company') {
      return Response.json({ id: ID });
    }
    return path === '/join-company/check' ? checked() : Response.json(company);
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  send.mockReset();
  replace.mockReset();
});

const page = () => JoinPage({ params: Promise.resolve({ company: 'pine' }) });
const title = () => screen.getByRole('heading', { level: 1 }).textContent;
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const sentTo = (path: string): unknown[] =>
  send.mock.calls
    .filter(([url]) => String(url) === API + path)
    .map(([, options]) => JSON.parse(String(options?.body)));

async function askForCode(): Promise<void> {
  const shown = await page();
  act(() => {
    renderInTheme(shown);
  });
  type('Work email', EMAIL);
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  await waitFor(() => expect(title()).toBe('Check your email'));
}

describe('joining with a work email', () => {
  it('asks for the address, then the code, and goes on to their own link', async () => {
    await askForCode();
    expect(sentTo('/join-company')).toEqual([{ company: 'pine', email: EMAIL }]);
    expect(document.body.textContent).toContain(`on its way to ${EMAIL}No code?`);
    // The same words for everyone: it does not say that a mail was sent.
    expect(screen.getByText(/If you can join with this address/)).toBeTruthy();
    type('Code', '015237');
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/pine/invite/their-own-link'));
    expect(sentTo('/join-company/check')).toEqual([{ id: ID, code: '015237' }]);
  });

  it('takes the longer code too, and a code pasted with words around it', async () => {
    await askForCode();
    type('Code', 'km7pq');
    expect(screen.getByLabelText<HTMLInputElement>('Code').value).toBe('KM7PQ');
    expect(sentTo('/join-company/check')).toEqual([]);
    type('Code', 'Your code: KM7PQ2RST4.');
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/pine/invite/their-own-link'));
    expect(sentTo('/join-company/check')).toEqual([{ id: ID, code: 'KM7PQ2RST4' }]);
  });

  it('says that an admin decides, and asks nothing more', async () => {
    checked = () => Response.json({ waiting: true });
    await askForCode();
    type('Code', '015237');
    await waitFor(() => expect(title()).toBe('Almost there'));
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(replace).not.toHaveBeenCalled();
  });

  it('says at the field that a code is wrong', async () => {
    const error = { code: 'validation_failed', details: [{ path: 'body.code' }] };
    checked = () => Response.json({ error }, { status: 400 });
    await askForCode();
    type('Code', '472601');
    expect(await screen.findByText(/This code is not right/)).toBeTruthy();
    expect(screen.getByLabelText('Code').getAttribute('aria-invalid')).toBe('true');
  });
});

describe('the page', () => {
  it('leads to sign-in where it is not turned on, and for who is signed in', async () => {
    company = { ...COMPANY, joining: undefined };
    await expect(page()).rejects.toThrow('NEXT_REDIRECT /pine');
    company = COMPANY;
    vi.mocked(loadMe).mockResolvedValue(signedInAs());
    await expect(page()).rejects.toThrow('NEXT_REDIRECT /pine');
  });

  it('is missing where companies have no address', async () => {
    vi.stubEnv('COMPANY_ADDRESSES', 'false');
    await expect(page()).rejects.toThrow('NEXT_NOT_FOUND');
  });
});
