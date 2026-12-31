import { readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { ReactNode } from 'react';
import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { personWith } from '../../../test/me';
import { request, resetRequest } from '../../../test/next-headers';
import { navigation, resetNavigation } from '../../../test/next-navigation';
import { renderInTheme } from '../../../test/render';
import LearnerLayout from '../../(learner)/layout';
import { ACCESS_TOKEN_COOKIE } from '../../_auth/session';
import AdminShellLayout from '../../admin/(shell)/layout';
import { toActivity } from '../../admin/_ui/activity';
import CompanyPage from '../../[company]/page';

vi.mock('next/headers', async () => (await import('../../../test/next-headers')).headersMock);
vi.mock(
  'next/navigation',
  async () => (await import('../../../test/next-navigation')).navigationMock,
);
vi.mock('../../(learner)/_guard/account', () => ({ loadAccount: async () => null }));
vi.mock('../../(learner)/_home/coach', () => ({ loadCoach: async () => null }));
vi.mock('../brand', () => ({
  loadBrand: async () => ({
    look: null,
    logo: null,
    background: null,
    signIn: null,
    icon: null,
    adminHome: null,
    theme: null,
  }),
}));

const signedIn = (company: string) => {
  request.cookies[ACCESS_TOKEN_COOKIE] = company;
};

beforeEach(() => {
  resetRequest();
  resetNavigation();
  vi.stubEnv('COMPANY_ADDRESSES', 'true');
  vi.stubEnv('API_BASE_URL', 'https://api.example.org');
  vi.stubGlobal('fetch', async (url: string, options: RequestInit) => {
    if (url.endsWith('/companies/acme')) {
      return Response.json({ error: { code: 'not_found' } }, { status: 404 });
    }
    const token = new Headers(options.headers).get('authorization');
    if (token === 'Bearer acme') {
      return Response.json({ error: { code: 'company_closed' } }, { status: 403 });
    }
    if (token === 'Bearer birch-new') {
      return Response.json({ error: { code: 'company_people_limit', limit: 27 } }, { status: 409 });
    }
    return url.endsWith('/me')
      ? Response.json(personWith('admin'))
      : Response.json({ error: { code: 'not_found' } }, { status: 404 });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe.each([
  ['admin', AdminShellLayout],
  ['learner', LearnerLayout],
] as const)('company access on the %s pages', (_area, layout) => {
  it('replaces a closed company’s page and keeps the other company’s page', async () => {
    signedIn('acme');
    renderInTheme(await layout({ children: 'Company data' }));
    expect(screen.queryByText('Company data')).toBeNull();
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.getByText('This LMS is closed.')).toBeTruthy();
    expect(screen.getByText('Ask the person who runs it.')).toBeTruthy();
    cleanup();
    signedIn('birch');
    renderInTheme(await layout({ children: 'Company data' }));
    expect(screen.getByText('Company data')).toBeTruthy();
    expect(screen.queryByText('This LMS is closed.')).toBeNull();
  });

  it('explains a first sign-in refused by the people limit', async () => {
    signedIn('birch-new');
    renderInTheme(await layout({ children: 'Company data' }));
    expect(screen.queryByText('Company data')).toBeNull();
    expect(screen.getByText(/27.*ask the person who runs/i)).toBeTruthy();
  });
});

// A navigation within a shell reuses its layout. Each page must check the session again.
const routes = ['admin', '(learner)'].flatMap((area) => {
  const folder = join(import.meta.dirname, '..', '..', area);
  return readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .filter((file) => file !== join('sign-up', 'page.tsx'))
    .filter((file) => ['page.tsx', 'route.ts'].includes(basename(file)))
    .map((file) => [join(area, file), join(folder, file)] as const);
});

interface SignedInPage {
  default: () => Promise<ReactNode>;
  generateMetadata: (props: { params: Promise<object> }) => Promise<{ title: string }>;
}

const pages = routes.filter(([name]) => basename(name) === 'page.tsx');
it.each(pages)('checks the current company on each visit to %s', async (name, path) => {
  const page = (await import(path)) as SignedInPage;
  const props = { params: Promise.resolve({}) };
  signedIn('birch');
  expect((await page.generateMetadata(props)).title).not.toContain('This LMS is closed.');
  signedIn('acme');
  expect((await page.generateMetadata(props)).title).toContain('This LMS is closed.');
  renderInTheme(await page.default());
  expect(screen.getByText('This LMS is closed.')).toBeTruthy();
  expect(screen.getByText('Ask the person who runs it.')).toBeTruthy();
  if (name.includes('(shell)') || name.includes('(learner)')) {
    expect(navigation.refresh).toHaveBeenCalledOnce();
  }
});

const reads = routes.filter(([name]) => basename(name) === 'route.ts');
it.each(reads)('refuses a closed company at %s, including exports', async (_name, path) => {
  const { GET } = (await import(path)) as { GET: (request: Request) => Promise<Response> };
  const url = new URL('https://lms.example.org/admin/');
  if (path.endsWith(join('desktop', 'test', 'route.ts'))) {
    url.searchParams.set('company', personWith().organisationId);
  }
  const get = () => GET(new Request(url));
  signedIn('acme');
  const refused = await get();
  expect(refused.status).toBe(403);
  expect(await refused.text()).toBe('This LMS is closed. Ask the person who runs it.');
  expect(refused.headers.get('cache-control')).toBe('no-store');
  signedIn('birch');
  expect((await get()).status).not.toBe(403);
});

it('hides the closed address even from its own signed-in visitor', async () => {
  signedIn('acme');
  await expect(CompanyPage({ params: Promise.resolve({ company: 'acme' }) })).rejects.toThrow(
    'NEXT_NOT_FOUND',
  );
  signedIn('birch');
  renderInTheme(await CompanyPage({ params: Promise.resolve({ company: 'acme' }) }));
  expect(screen.getByText('This page does not exist')).toBeTruthy();
});

it.each([
  ['organisation.closed', 'Closed'],
  ['organisation.reopened', 'Reopened'],
])('names %s in both the audit log and recent activity', (action, verb) => {
  expect(
    toActivity(
      {
        action,
        id: '11111111-1111-4111-8111-111111111101',
        at: '2026-12-22T19:00:00.000Z',
        actor: null,
        subject: {
          type: 'organisation',
          name: 'Birch',
          id: '11111111-1111-4111-8111-111111111102',
          status: 'active',
        },
        details: {},
        requestId: null,
      },
      [],
    ),
  ).toMatchObject({ did: verb.toLowerCase(), to: 'Birch' });
});
