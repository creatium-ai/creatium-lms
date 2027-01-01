import type { LearningLogEvent } from '@open-lms/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../../test/courses';
import { aPerson, PERSON_ID } from '../../../../../../../test/people';
import { fetchLearningLog } from '../../../../../../_api/learning-log';
import { loadPerson } from '../../../../../../_api/people';
import { NO_FILTERS } from '../address';
import { loadLog } from '../load';

vi.mock('../../../../../../_api/learning-log', () => ({ fetchLearningLog: vi.fn() }));
vi.mock('../../../../../../_api/people', () => ({ loadPerson: vi.fn() }));

const EVENT: LearningLogEvent = {
  id: PERSON_ID,
  at: '2026-12-01T09:00:00.000001Z',
  kind: 'lesson_completed',
  person: { id: PERSON_ID, displayName: 'Ada Lind', email: null },
  course: { id: COURSE_ID, title: 'First aid' },
  lesson: { id: COURSE_ID, title: 'Burns' },
};
const page = (items: LearningLogEvent[], nextCursor: string | null = null) =>
  ({ ok: true, data: { items, nextCursor } }) as const;
const fetched = vi.mocked(fetchLearningLog);

beforeEach(() => {
  fetched.mockReset();
  vi.mocked(loadPerson).mockReset();
});

describe('reading a page of the learning log', () => {
  it('gives the steps as sentences, and names the filters from them', async () => {
    fetched.mockResolvedValue(page([EVENT], 'c2'));
    const state = { ...NO_FILTERS, person: PERSON_ID, course: COURSE_ID };
    const view = await loadLog(state, ['people.read']);
    expect(view).toMatchObject({
      kind: 'records',
      next: 'c2',
      names: { person: 'Ada Lind', course: 'First aid' },
      rows: [
        {
          who: 'Ada Lind',
          whoHref: `/admin/people/${PERSON_ID}`,
          did: 'completed',
          lesson: 'Burns',
          courseHref: `/admin/analytics/${COURSE_ID}?course=First+aid`,
        },
      ],
    });
    expect(loadPerson).not.toHaveBeenCalled();
  });

  it('gives no way to a person the reader may not open', async () => {
    fetched.mockResolvedValue(page([EVENT]));
    expect(await loadLog(NO_FILTERS, [])).toMatchObject({ rows: [{ whoHref: null }] });
  });

  it('still names the person when nothing was found', async () => {
    fetched.mockResolvedValue(page([]));
    vi.mocked(loadPerson).mockResolvedValue({ ok: true, data: aPerson() });
    const view = await loadLog({ ...NO_FILTERS, person: PERSON_ID }, []);
    expect(view.names).toEqual({ person: 'Farid Haddad', course: null });
  });

  it('goes back to the first page when only the page link is bad', async () => {
    fetched
      .mockResolvedValueOnce({ ok: false, kind: 'invalid', paths: ['query.cursor'] })
      .mockResolvedValueOnce(page([EVENT]));
    const view = await loadLog({ ...NO_FILTERS, after: 'old' }, []);
    expect(view).toMatchObject({ kind: 'records', recovered: true, state: { after: null } });
  });

  it('tells a search that took too long from other problems', async () => {
    fetched.mockResolvedValueOnce({ ok: false, kind: 'too_broad' });
    expect(await loadLog(NO_FILTERS, [])).toMatchObject({ problem: { kind: 'too_broad' } });
  });
});
