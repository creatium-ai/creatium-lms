// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { anEnrolment, COURSE_ID, LEARNER_ID } from '../../../../../../test/courses';
import { aListedPerson, PERSON_ID } from '../../../../../../test/people';
import { enrolPerson, removeEnrolment } from '../../../../../_api/courses';
import { fetchPeople } from '../../../../../_api/people';
import { enrolRound, removeLearner, searchPeople } from '../enrol';

vi.mock('../../../../../_api/courses', () => ({ enrolPerson: vi.fn(), removeEnrolment: vi.fn() }));
vi.mock('../../../../../_api/people', () => ({ fetchPeople: vi.fn() }));

beforeEach(() => vi.clearAllMocks());

describe('finding people to enrol', () => {
  it('asks for a page of matches and marks who cannot be enrolled', async () => {
    const gone = aListedPerson({ id: LEARNER_ID, displayName: null, status: 'deactivated' });
    vi.mocked(fetchPeople).mockResolvedValue({
      ok: true,
      data: { items: [aListedPerson({ status: 'invited' }), gone], nextCursor: 'n' },
    });
    expect(await searchPeople({ q: 'far', after: 'c' })).toEqual({
      kind: 'people',
      next: 'n',
      people: [
        { id: PERSON_ID, name: 'Farid Haddad', email: aListedPerson().email, canEnrol: true },
        {
          id: LEARNER_ID,
          name: aListedPerson().email,
          email: aListedPerson().email,
          canEnrol: false,
        },
      ],
    });
    expect(fetchPeople).toHaveBeenCalledWith('q=far&cursor=c&limit=25');
  });

  it('restarts only for a rejected page cursor', async () => {
    vi.mocked(fetchPeople)
      .mockResolvedValueOnce({ ok: false, kind: 'invalid', paths: ['query.cursor'] })
      .mockResolvedValueOnce({ ok: false, kind: 'invalid', paths: ['query.q'] });
    expect(await searchPeople({ q: 'lee', after: 'old' })).toMatchObject({ restart: true });
    expect(await searchPeople({ q: 'lee', after: 'old' })).not.toHaveProperty('restart');
  });

  it('lists everyone for no search, and refuses input that is not one', async () => {
    vi.mocked(fetchPeople).mockResolvedValue({ ok: false, kind: 'forbidden' });
    expect(await searchPeople({})).toEqual({ kind: 'forbidden' });
    expect(fetchPeople).toHaveBeenCalledWith('limit=25');
    expect(await searchPeople({ q: 5 })).toMatchObject({ kind: 'failed' });
  });
});

describe('enrolling a round of people', () => {
  it('gives each person their own answer', async () => {
    vi.mocked(enrolPerson)
      .mockResolvedValueOnce({ ok: true, data: anEnrolment() })
      .mockResolvedValueOnce({ ok: false, kind: 'conflict' });
    expect(await enrolRound(COURSE_ID, [LEARNER_ID, PERSON_ID])).toEqual([
      { userId: LEARNER_ID, outcome: 'enrolled' },
      { userId: PERSON_ID, outcome: 'deactivated' },
    ]);
  });

  it('marks who was in already, when the server says so', async () => {
    vi.mocked(enrolPerson)
      .mockResolvedValueOnce({ ok: true, data: { ...anEnrolment(), changed: false } })
      .mockResolvedValueOnce({ ok: true, data: { ...anEnrolment(), changed: true } });
    expect(await enrolRound(COURSE_ID, [LEARNER_ID, PERSON_ID])).toEqual([
      { userId: LEARNER_ID, outcome: 'enrolled', already: true },
      { userId: PERSON_ID, outcome: 'enrolled' },
    ]);
  });

  it.each([
    [{ ok: false, kind: 'unavailable', reason: 'network' }, 'due_unconfirmed'],
    [{ ok: false, kind: 'unreadable', requestId: null }, 'due_unconfirmed'],
    [{ ok: false, kind: 'error', requestId: null }, 'due_unconfirmed'],
    [{ ok: false, kind: 'unavailable', reason: 'auth' }, 'unreachable'],
    [{ ok: false, kind: 'forbidden' }, 'forbidden'],
  ] as const)(
    'distinguishes ambiguous results from clear refusals (%j)',
    async (failure, outcome) => {
      vi.mocked(enrolPerson).mockResolvedValue(failure);
      const due = { kind: 'fixed', at: '2999-01-12T23:59:59.000Z' };
      expect(await enrolRound(COURSE_ID, [LEARNER_ID], due)).toEqual([
        { userId: LEARNER_ID, outcome },
      ]);
      expect(await enrolRound(COURSE_ID, [LEARNER_ID])).toEqual([
        {
          userId: LEARNER_ID,
          outcome: outcome === 'due_unconfirmed' ? 'enrolment_unconfirmed' : outcome,
        },
      ]);
      expect(vi.mocked(enrolPerson).mock.calls).toEqual([
        [COURSE_ID, LEARNER_ID, due],
        [COURSE_ID, LEARNER_ID, undefined],
      ]);
    },
  );

  it.each([
    ['not_found', 'gone'],
    ['forbidden', 'forbidden'],
    ['signed_out', 'signed_out'],
  ] as const)('says %s is %s', async (kind, outcome) => {
    vi.mocked(enrolPerson).mockResolvedValue({ ok: false, kind });
    expect(await enrolRound(COURSE_ID, [LEARNER_ID])).toEqual([{ userId: LEARNER_ID, outcome }]);
  });

  it('sends nothing for more than a round, or for ids that are not ids', async () => {
    expect(await enrolRound(COURSE_ID, Array(11).fill(LEARNER_ID))).toEqual([]);
    expect(await enrolRound('../x', [LEARNER_ID])).toEqual([]);
    expect(await enrolRound(COURSE_ID, ['../me'])).toEqual([]);
    expect(enrolPerson).not.toHaveBeenCalled();
  });
});

describe('removing a learner', () => {
  const review = 'a'.repeat(64);
  it('removes them, or says why not', async () => {
    vi.mocked(removeEnrolment).mockResolvedValueOnce({
      ok: true,
      data: anEnrolment({ removedAt: '2026-11-05T09:00:00.000Z' }),
    });
    expect(await removeLearner(COURSE_ID, LEARNER_ID, review)).toEqual({ kind: 'done' });
    expect(removeEnrolment).toHaveBeenCalledWith(COURSE_ID, LEARNER_ID, undefined, review);
    vi.mocked(removeEnrolment).mockResolvedValueOnce({ ok: false, kind: 'not_found' });
    expect(await removeLearner(COURSE_ID, LEARNER_ID, review)).toEqual({ kind: 'gone' });
    expect(await removeLearner(COURSE_ID, null, review)).toMatchObject({ kind: 'failed' });
  });

  it('does not call someone removed whom an enrolment rule keeps enrolled', async () => {
    vi.mocked(removeEnrolment).mockResolvedValueOnce({
      ok: true,
      data: anEnrolment({ byHand: false }),
    });
    expect(await removeLearner(COURSE_ID, LEARNER_ID, review)).toEqual({ kind: 'kept' });
    vi.mocked(removeEnrolment).mockResolvedValueOnce({ ok: false, kind: 'conflict' });
    expect(await removeLearner(COURSE_ID, LEARNER_ID, review)).toEqual({ kind: 'conflict' });
    vi.mocked(removeEnrolment).mockResolvedValueOnce({
      ok: false,
      kind: 'conflict',
      paths: ['query.review'],
    });
    expect(await removeLearner(COURSE_ID, LEARNER_ID, review)).toEqual({ kind: 'review_changed' });
  });
});

describe('enrolling someone whose access ends before the due date', () => {
  it('says so, and not that something went wrong', async () => {
    vi.mocked(enrolPerson).mockResolvedValue({
      ok: false,
      kind: 'invalid',
      paths: ['body.due.at'],
    });
    const due = { kind: 'fixed', at: '2999-01-14T23:59:59.000Z' };
    expect(await enrolRound(COURSE_ID, [LEARNER_ID], due)).toEqual([
      { userId: LEARNER_ID, outcome: 'ends_before' },
    ]);
  });
});
