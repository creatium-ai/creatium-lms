// @vitest-environment node
import { COMPANY_HEADERS, NewLmsResponse } from '@open-lms/contracts';
import { NextRequest, type NextResponse } from 'next/server';
import { beforeEach, expect, it, vi } from 'vitest';
import { personWith } from '../../../test/me';
import { readAnswer } from '../../_api/call';
import type { MeRequest } from '../../_api/me';
import { refusedIn } from '../../_lms/wanted-lms';
import { GET } from '../open/route';

const api = vi.hoisted(() => ({ fetchMe: vi.fn(), readMyLms: vi.fn(), postNewLms: vi.fn() }));
vi.mock('../../_api/me', () => ({ fetchMe: api.fetchMe }));
vi.mock('../../_api/my-lms', () => ({ readMyLms: api.readMyLms, postNewLms: api.postNewLms }));
vi.mock('../../_auth/session', () => ({
  apiBaseUrl: () => 'http://api.example.test',
  getAccessToken: () => Promise.resolve('token'),
  isRenewalPending: () => Promise.resolve(false),
}));

const PINE = '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a01';
const BIRCH = '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a02';
const WANTED = { name: 'Birch Bay', slug: 'birch-bay', email: 'ria@example.org' };
const packed = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const visit = (cookie = `lms_wanted=${packed(WANTED)}`) =>
  GET(new NextRequest('https://learn.example.org/sign-up/open', { headers: { cookie } }));
const target = (response: Response) => response.headers.get('location');
const cookiesOf = (response: Response) => response.headers.getSetCookie().join('\n');
const mine = (items: object[], canCreate = true) =>
  api.readMyLms.mockResolvedValue({ ok: true, data: { items, canCreate } });
const refused = (code: string, paths?: string[]) =>
  api.postNewLms.mockResolvedValue({
    ok: false,
    failure: { code, status: 0, requestId: null, paths },
  });
let email: string;

beforeEach(() => {
  email = 'Ria@example.org';
  vi.resetAllMocks();
  // Learner in Pine School, admin of the one they make.
  api.fetchMe.mockImplementation(async ({ company }: MeRequest) => {
    const inBirch = company?.[COMPANY_HEADERS.open] === BIRCH;
    const me = inBirch ? personWith('admin') : personWith();
    return { kind: 'ok', me: { ...me, email, organisationId: inBirch ? BIRCH : PINE } };
  });
  mine([{ id: PINE, name: 'Pine School', slug: 'pine' }]);
  api.postNewLms.mockResolvedValue({ ok: true, data: { id: BIRCH } });
});

it('makes the company, opens it, and does so once', async () => {
  const response = await visit();
  const [body, context] = api.postNewLms.mock.lastCall as [object, MeRequest];
  expect(body).toEqual({ name: 'Birch Bay', slug: 'birch-bay' });
  // Without the page's LMS the API refuses a change from someone in several.
  expect(context.company).toEqual({ [COMPANY_HEADERS.open]: PINE, [COMPANY_HEADERS.page]: PINE });
  // The same setup as after "New LMS", with the name done.
  expect(target(response)).toBe(`/admin/setup?step=brand&new=${BIRCH}`);
  expect(cookiesOf(response)).toContain(`lms_company=${BIRCH}`);
  expect(cookiesOf(response)).toMatch(/lms_wanted=;.*Path=\/sign-up;.*Max-Age=0/i);
});

const THEIRS = [
  { id: PINE, name: 'Pine School', slug: 'pine' },
  { id: BIRCH, name: 'Renamed since', slug: 'birch-bay' },
];

it('opens the one they have at that address already, and makes no second', async () => {
  mine(THEIRS);
  expect(cookiesOf(await visit())).toContain(`lms_company=${BIRCH}`);
  expect(api.postNewLms).not.toHaveBeenCalled();
});

it('does not take another company with the same name for theirs', async () => {
  mine([{ id: PINE, name: 'Birch Bay', slug: 'birch-bay-2' }]);
  expect(cookiesOf(await visit())).toContain(`lms_company=${BIRCH}`);
  expect(api.postNewLms).toHaveBeenCalledOnce();
});

it('opens what a reload or a second tab made a moment ago', async () => {
  refused('conflict', ['body.slug']);
  api.readMyLms.mockResolvedValueOnce({ ok: true, data: { items: [THEIRS[0]], canCreate: true } });
  mine(THEIRS);
  const response = await visit();
  expect(target(response)).toBe('/admin');
  expect(cookiesOf(response)).toContain(`lms_company=${BIRCH}`);
  expect(cookiesOf(response)).not.toContain('lms_refused');
});

it('takes them home where every account has one LMS', async () => {
  const data = { items: [THEIRS[0]], canCreate: false, oneEach: true };
  api.readMyLms.mockResolvedValue({ ok: true, data });
  const response = await visit();
  expect(target(response)).toBe('/learner');
  expect(cookiesOf(response)).toContain(`lms_company=${PINE}`);
  expect(api.postNewLms).not.toHaveBeenCalled();
});

it.each([
  ['they may not make one', () => mine([], false), '/account/lms/new', 0],
  ['no clear answer came', () => refused('unreachable'), '/account/lms', 1],
  [
    'their list does not come',
    () => api.readMyLms.mockResolvedValue({ ok: false }),
    '/account/lms',
    0,
  ],
])('leads on to a page that says what to do when %s', async (_why, arrange, page, asked) => {
  arrange();
  expect(target(await visit())).toBe(page);
  expect(api.postNewLms).toHaveBeenCalledTimes(asked);
});

it.each([
  ['body.slug', 'full', 'taken'],
  ['companies', 'account_limit', 'account_limit'],
  ['companies', 'full', 'full'],
])('keeps what they typed and the reason for %s (%s)', async (path, message, why) => {
  const error = { code: 'conflict', details: [{ path, message }] };
  const reply = Response.json({ error }, { status: 409 });
  api.postNewLms.mockResolvedValue(await readAnswer(reply, NewLmsResponse));
  const response = await visit();
  expect(target(response)).toBe('/account/lms/new?refused=1');
  const jar = (response as NextResponse).cookies;
  const typed = { name: 'Birch Bay', slug: 'birch-bay', why };
  expect(refusedIn(jar, { refused: '1' })).toEqual(typed);
  // Opened later in the usual way, the page is empty.
  expect(refusedIn(jar, {})).toBeUndefined();
  expect(cookiesOf(response)).toMatch(/lms_refused=.*Path=\/account\/lms\/new;.*HttpOnly/i);
  expect(cookiesOf(response)).toMatch(/lms_wanted=;/);
});

it('makes nothing for another person than the one who typed the code', async () => {
  email = 'someone@example.org';
  expect(target(await visit())).toBe('/account/lms');
  expect(api.postNewLms).not.toHaveBeenCalled();
});

it.each(['', 'lms_wanted=x', `lms_wanted=${packed({ ...WANTED, slug: 'admin' })}`])(
  'does nothing by a link alone: %j',
  async (cookie) => {
    expect(target(await visit(cookie))).toBe('/sign-in');
    expect(api.fetchMe).not.toHaveBeenCalled();
  },
);
