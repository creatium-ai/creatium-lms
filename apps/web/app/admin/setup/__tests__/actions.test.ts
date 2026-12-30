// @vitest-environment node
import type { InviteResult } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { personWith, signedInAs } from '../../../../test/me';
import type { ApiFailure } from '../../../_api/admin-call';
import { loadMe } from '../../../_api/me';
import { addSample, enrolPerson, fetchCourse } from '../../../_api/courses';
import { aCourse, COURSE_ID } from '../../../../test/courses';
import { fetchSetup, putSetup } from '../../../_api/setup';
import { invitePeople } from '../../(shell)/people/_actions/invites';
import { addSampleAction, finishSetup, inviteTeamAction, saveSetup } from '../actions';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../_api/courses', () => ({
  addSample: vi.fn(),
  enrolPerson: vi.fn(),
  fetchCourse: vi.fn(),
  removeEnrolment: vi.fn(),
}));
vi.mock('../../../_api/people', () => ({ fetchPeople: vi.fn() }));
vi.mock('../../(shell)/people/_actions/invites', () => ({ invitePeople: vi.fn() }));
vi.mock('../../../_api/setup', () => ({ fetchSetup: vi.fn(), putSetup: vi.fn() }));

const { organisationId } = personWith();
const input = {
  name: 'North School',
  choices: { signIn: 'google', people: 'csv', content: 'upload' },
  version: 7,
} as const;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(loadMe).mockResolvedValue(signedInAs('it_admin'));
});

it('checks permission and the organisation again before saving a draft', async () => {
  vi.mocked(loadMe).mockResolvedValueOnce(signedInAs('manager'));
  expect(await saveSetup(organisationId, input)).toEqual({ kind: 'refused' });
  expect(await saveSetup('different', input)).toEqual({ kind: 'company_changed' });
  vi.mocked(loadMe).mockResolvedValueOnce({ kind: 'company_changed' });
  expect(await saveSetup(organisationId, input)).toEqual({ kind: 'company_changed' });
  expect(putSetup).not.toHaveBeenCalled();
});

it.each([
  { ...input, version: -1 },
  { ...input, logo: 'extra' },
  { ...input, choices: { ...input.choices, signIn: 'code' } },
  { ...input, choices: { ...input.choices, content: 'other' } },
  null,
])('rejects a malformed action without sending it to the API (%j)', async (invalid) => {
  expect(await saveSetup(organisationId, invalid)).toEqual({ kind: 'failed' });
  expect(putSetup).not.toHaveBeenCalled();
});

it.each(['  ', 'a'.repeat(81), 'school\t', '\ud800'])(
  'flags an invalid name (%j)',
  async (name) => {
    expect(await saveSetup(organisationId, { ...input, name })).toEqual({ kind: 'name' });
    expect(putSetup).not.toHaveBeenCalled();
  },
);

it('sends the trimmed name and original version, then refreshes setup and home', async () => {
  const setup = {
    ...input,
    version: 8,
    completedAt: '2026-12-22T10:00:00Z',
    slug: null,
  };
  vi.mocked(putSetup).mockResolvedValue({ ok: true, data: setup });
  expect(await saveSetup(organisationId, { ...input, name: ' North School ' })).toEqual({
    kind: 'saved',
    setup,
  });
  expect(putSetup).toHaveBeenCalledWith(input);
  expect(revalidatePath).toHaveBeenCalledWith('/admin');
  expect(revalidatePath).toHaveBeenCalledWith('/admin/setup');
});

it.each<[ApiFailure, string]>([
  [{ kind: 'invalid', paths: ['body.name'] }, 'name'],
  [{ kind: 'invalid', paths: ['body.choices'] }, 'failed'],
  [{ kind: 'conflict' }, 'conflict'],
  [{ kind: 'signed_out' }, 'refused'],
  [{ kind: 'forbidden' }, 'refused'],
  [{ kind: 'account', state: 'deactivated' }, 'refused'],
  [{ kind: 'account', state: 'company_changed' }, 'company_changed'],
  [{ kind: 'error', requestId: 'req-9' }, 'failed'],
  [{ kind: 'unavailable', reason: 'auth' }, 'failed'],
  [{ kind: 'unavailable', reason: 'network' }, 'unreachable'],
  [{ kind: 'unreadable', requestId: 'req-9' }, 'unreachable'],
])('reports a refusal (%j) without revalidating the draft', async (failure, kind) => {
  vi.mocked(putSetup).mockResolvedValue({ ok: false, ...failure });
  expect(await saveSetup(organisationId, input)).toEqual({ kind });
  expect(revalidatePath).not.toHaveBeenCalled();
});

it('says it failed if a successful PUT does not confirm completion', async () => {
  const data = { ...input, completedAt: null, slug: null };
  vi.mocked(putSetup).mockResolvedValue({ ok: true, data });
  expect(await saveSetup(organisationId, input)).toEqual({ kind: 'failed' });
  expect(revalidatePath).not.toHaveBeenCalled();
});

it('renames without finishing, and refreshes the settings page', async () => {
  const setup = { name: 'West School', choices: null, version: 0 };
  const data = { ...setup, completedAt: null, slug: null };
  vi.mocked(putSetup).mockResolvedValue({ ok: true, data });
  const body = { name: 'West School', version: 0, finish: false };
  expect(await saveSetup(organisationId, body)).toEqual({ kind: 'saved', setup: data });
  expect(revalidatePath).toHaveBeenCalledWith('/admin/settings/general');
});

const OPEN = {
  name: 'North School',
  choices: null,
  version: 2,
  completedAt: null,
  slug: null,
};
const FINISHED = { ...OPEN, version: 3, completedAt: '2026-12-22T10:00:00Z' };

it('finishes with the newest name, and asks nothing when someone else saved just then', async () => {
  vi.mocked(fetchSetup)
    .mockResolvedValueOnce({ ok: true, data: OPEN })
    .mockResolvedValueOnce({ ok: true, data: { ...OPEN, name: 'West', version: 3 } });
  vi.mocked(putSetup)
    .mockResolvedValueOnce({ ok: false, kind: 'conflict' })
    .mockResolvedValueOnce({ ok: true, data: FINISHED });
  expect(await finishSetup(organisationId)).toEqual({ kind: 'saved', setup: FINISHED });
  expect(putSetup).toHaveBeenLastCalledWith({ name: 'West', previousName: 'West', version: 3 });
});

describe('a rename that is sent again, after an answer that was lost', () => {
  const rename = { name: 'West', previousName: 'North School', version: 2, finish: false } as const;
  const stored = (name: string) => ({ ok: true, data: { ...FINISHED, name } }) as const;

  beforeEach(() => {
    vi.mocked(putSetup).mockResolvedValue({ ok: false, kind: 'conflict' });
  });

  it('is saved when that is the name by now', async () => {
    vi.mocked(fetchSetup).mockResolvedValue(stored('West'));
    const sent = { ...rename, name: ' West ' };
    expect(await saveSetup(organisationId, sent)).toEqual({
      kind: 'saved',
      setup: stored('West').data,
    });
    expect(revalidatePath).toHaveBeenCalledWith('/admin/settings/general');
  });

  it.each([
    ['someone else gave another name', stored('East')],
    ['the name cannot be read', { ok: false, kind: 'unavailable', reason: 'network' } as const],
  ])('is a conflict when %s', async (_why, now) => {
    vi.mocked(fetchSetup).mockResolvedValue(now);
    expect(await saveSetup(organisationId, rename)).toEqual({ kind: 'conflict' });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

it('tells a lost answer to finishing from one to only reading', async () => {
  const lost = { ok: false, kind: 'unavailable', reason: 'network' } as const;
  vi.mocked(fetchSetup).mockResolvedValueOnce(lost);
  expect(await finishSetup(organisationId)).toEqual({ kind: 'failed' });
  vi.mocked(fetchSetup).mockResolvedValue({ ok: true, data: OPEN });
  vi.mocked(putSetup).mockResolvedValue(lost);
  expect(await finishSetup(organisationId)).toEqual({ kind: 'unreachable' });
});

it('leaves a finished setup alone, and refuses another company', async () => {
  vi.mocked(fetchSetup).mockResolvedValue({ ok: true, data: FINISHED });
  expect(await finishSetup(organisationId)).toEqual({ kind: 'saved', setup: FINISHED });
  expect(await finishSetup('different')).toEqual({ kind: 'company_changed' });
  expect(putSetup).not.toHaveBeenCalled();
});

it('shows the sample course in the list once it is there', async () => {
  vi.mocked(addSample).mockResolvedValueOnce({ ok: false, kind: 'forbidden' });
  expect(await addSampleAction(organisationId)).toEqual({ kind: 'failed' });
  expect(revalidatePath).not.toHaveBeenCalled();
  vi.mocked(addSample).mockResolvedValueOnce({
    ok: true,
    data: { id: COURSE_ID, title: 'Data safety' } as never,
  });
  expect(await addSampleAction(organisationId)).toEqual({
    kind: 'added',
    course: COURSE_ID,
    title: 'Data safety',
  });
  expect(revalidatePath).toHaveBeenCalledWith('/admin/courses');
});

it('tells a lost answer about the sample from a no', async () => {
  const lost = { ok: false, kind: 'unavailable', reason: 'network' } as const;
  vi.mocked(addSample).mockResolvedValueOnce(lost);
  expect(await addSampleAction(organisationId)).toEqual({ kind: 'unreachable' });
});

it('adds and sends nothing once another tab is signed in to another company', async () => {
  const body = { emails: ['jo@example.org'], role: null, unitId: null };
  expect(await addSampleAction('different')).toEqual({ kind: 'refused' });
  expect(await inviteTeamAction('different', body)).toEqual({ kind: 'other_company' });
  expect(addSample).not.toHaveBeenCalled();
  expect(invitePeople).not.toHaveBeenCalled();
  const sent = { kind: 'sent' as const, results: [] };
  vi.mocked(invitePeople).mockResolvedValue(sent);
  expect(await inviteTeamAction(organisationId, body)).toEqual(sent);
  expect(invitePeople).toHaveBeenCalledExactlyOnceWith(body);
});

describe('the course of setup', () => {
  const body = { emails: ['jo@example.org'], role: null, unitId: null };
  const person = (at: number) => `11111111-1111-4111-8111-1111111111${10 + at}`;
  const invited = (at: number, outcome: 'invited' | 'just_invited' | 'already_member') =>
    ({ email: `p${at}@example.org`, outcome, personId: person(at) }) as const;
  const invite = (...results: InviteResult[]) => {
    vi.mocked(invitePeople).mockResolvedValue({ kind: 'sent', results });
    return inviteTeamAction(organisationId, body, COURSE_ID);
  };
  const givenTo = () => vi.mocked(enrolPerson).mock.calls.map(([course, who]) => [course, who]);
  const enrolled = { ok: true, data: { changed: true } } as Awaited<ReturnType<typeof enrolPerson>>;

  beforeEach(() => {
    vi.mocked(enrolPerson).mockResolvedValue(enrolled);
    vi.mocked(fetchCourse).mockResolvedValue({ ok: true, data: aCourse({ published: true }) });
  });

  it('goes to everyone invited now, also when the list is sent again, and to nobody else', async () => {
    const answer = await invite(
      invited(1, 'invited'),
      invited(2, 'just_invited'),
      invited(3, 'already_member'),
      { email: 'nobody', outcome: 'invalid' },
    );
    expect(givenTo()).toEqual([
      [COURSE_ID, person(1)],
      [COURSE_ID, person(2)],
    ]);
    expect(answer).toMatchObject({ course: { id: COURSE_ID, published: true, left: [] } });
  });

  it('reaches more people than one round holds', async () => {
    await invite(...Array.from({ length: 23 }, (_, at) => invited(at, 'invited')));
    expect(new Set(givenTo().map(([, who]) => who)).size).toBe(23);
  });

  it('leaves the invite standing when it could not be given, and names who has none', async () => {
    vi.mocked(enrolPerson).mockResolvedValueOnce({ ok: false, kind: 'forbidden' });
    const answer = await invite(invited(1, 'invited'), invited(2, 'invited'));
    expect(answer).toMatchObject({ kind: 'sent', course: { left: ['p1@example.org'] } });
  });

  it('says that a draft is not seen yet', async () => {
    vi.mocked(fetchCourse).mockResolvedValue({ ok: true, data: aCourse({ published: false }) });
    expect(await invite(invited(1, 'invited'))).toMatchObject({ course: { published: false } });
  });

  it('is not called a draft when that could not be read', async () => {
    vi.mocked(fetchCourse).mockResolvedValue({ ok: false, kind: 'forbidden' });
    expect(await invite(invited(1, 'invited'))).toMatchObject({ course: { published: true } });
  });

  it('is given to nobody without a course, or in another company', async () => {
    vi.mocked(invitePeople).mockResolvedValue({ kind: 'sent', results: [invited(1, 'invited')] });
    for (const course of [undefined, null, '../../evil']) {
      expect(await inviteTeamAction(organisationId, body, course)).not.toHaveProperty('course');
    }
    expect(await inviteTeamAction('different', body, COURSE_ID)).toEqual({ kind: 'other_company' });
    expect(enrolPerson).not.toHaveBeenCalled();
  });
});
