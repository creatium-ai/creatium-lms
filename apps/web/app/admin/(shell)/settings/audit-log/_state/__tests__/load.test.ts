import type { AuditEvent, Permission } from '@open-lms/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { anAuditEvent } from '../../../../../../../test/audit';
import { aCourse, COURSE_ID } from '../../../../../../../test/courses';
import { aPerson, PERSON_ID } from '../../../../../../../test/people';
import { fetchAuditEvents } from '../../../../../../_api/audit-events';
import { loadCourse } from '../../../../../../_api/courses';
import { loadPerson } from '../../../../../../_api/people';
import { toAuditRow } from '../../_copy/sentence';
import { NO_FILTERS } from '../address';
import { loadAudit } from '../load';

vi.mock('../../../../../../_api/audit-events', () => ({ fetchAuditEvents: vi.fn() }));
vi.mock('../../../../../../_api/courses', () => ({ loadCourse: vi.fn() }));
vi.mock('../../../../../../_api/people', () => ({ loadPerson: vi.fn() }));
vi.mock('../connections', () => ({
  connectionTimesOf: vi.fn().mockResolvedValue({ t1: '2026-10-14T14:20:00.000Z' }),
}));
vi.mock('../units', () => ({ unitNamesOf: vi.fn().mockResolvedValue({ u1: 'Sales' }) }));

const KNOWN = {
  units: { u1: 'Sales' },
  connections: { t1: '2026-10-14T14:20:00.000Z' },
};
const MAY: Permission[] = ['audit.read', 'people.read'];

const page = (items: AuditEvent[], nextCursor: string | null = null, total?: number) =>
  ({ ok: true, data: { items, nextCursor, total } }) as const;

beforeEach(() => {
  vi.mocked(fetchAuditEvents).mockReset();
  vi.mocked(loadPerson).mockReset();
  vi.mocked(loadCourse).mockReset();
});

describe('reading a page of the log', () => {
  it('gives the records as sentences and where the next page starts', async () => {
    const event = anAuditEvent({ action: 'unit.member_added', details: { unitId: 'u1' } });
    vi.mocked(fetchAuditEvents).mockResolvedValue(page([event], 'c2', 87));
    expect(await loadAudit(NO_FILTERS, MAY)).toEqual({
      kind: 'records',
      state: NO_FILTERS,
      rows: [toAuditRow(event, KNOWN, MAY)],
      next: 'c2',
      total: 87,
      recovered: false,
      names: { who: null, about: null, course: null },
    });
  });

  it('goes back to the newest page when only the page link is bad', async () => {
    vi.mocked(fetchAuditEvents)
      .mockResolvedValueOnce({ ok: false, kind: 'invalid', paths: ['query.cursor'] })
      .mockResolvedValueOnce(page([anAuditEvent()]));
    const view = await loadAudit({ ...NO_FILTERS, after: 'old' }, MAY);
    expect(view).toMatchObject({ kind: 'records', recovered: true, state: { after: null } });
  });

  it('keeps a search the API stopped apart from other problems', async () => {
    vi.mocked(fetchAuditEvents).mockResolvedValueOnce({ ok: false, kind: 'too_broad' });
    expect(await loadAudit(NO_FILTERS, MAY)).toMatchObject({ problem: { kind: 'too_broad' } });
    vi.mocked(fetchAuditEvents).mockResolvedValueOnce({ ok: false, kind: 'forbidden' });
    expect(await loadAudit(NO_FILTERS, MAY)).toMatchObject({ problem: { kind: 'forbidden' } });
  });
});

describe('the selected course', () => {
  const state = { ...NO_FILTERS, course: COURSE_ID };
  const course = aCourse();
  const permissions = [...MAY, 'courses.manage'] as const;

  it('asks for edits to this course and uses the title in the records', async () => {
    const subject = {
      type: 'course',
      id: COURSE_ID,
      name: course.title,
      status: 'active',
    } as const;
    vi.mocked(fetchAuditEvents).mockResolvedValue(
      page([anAuditEvent({ action: 'course.updated', subject })]),
    );
    const view = await loadAudit(state, permissions);
    expect(fetchAuditEvents).toHaveBeenCalledWith(
      `subjectType=course&subjectId=${COURSE_ID}&limit=50&total=true`,
    );
    expect(view.names.course).toBe(course.title);
    expect(loadCourse).not.toHaveBeenCalled();
  });

  it('looks up the title on an empty page only with course access', async () => {
    vi.mocked(fetchAuditEvents).mockResolvedValue(page([]));
    await loadAudit(state, MAY);
    expect(loadCourse).not.toHaveBeenCalled();
    vi.mocked(loadCourse).mockResolvedValue({ ok: true, data: course });
    expect((await loadAudit(state, permissions)).names.course).toBe(course.title);
    expect(loadCourse).toHaveBeenCalledWith(COURSE_ID);
  });
});

describe('naming the people the filters hold', () => {
  it('takes the name from the records when they have it', async () => {
    const event = anAuditEvent({
      subject: { type: 'person', id: PERSON_ID, name: 'Rosa Lind', status: 'removed' },
    });
    vi.mocked(fetchAuditEvents).mockResolvedValue(page([event]));
    const view = await loadAudit({ ...NO_FILTERS, about: PERSON_ID }, MAY);
    expect(view.names).toEqual({ who: null, about: 'Rosa Lind', course: null });
    expect(loadPerson).not.toHaveBeenCalled();
  });

  it('asks for the person otherwise, and says nothing when there is none', async () => {
    vi.mocked(fetchAuditEvents).mockResolvedValue(page([]));
    vi.mocked(loadPerson).mockResolvedValueOnce({ ok: true, data: aPerson() });
    expect((await loadAudit({ ...NO_FILTERS, who: PERSON_ID }, MAY)).names.who).toBe(
      'Farid Haddad',
    );
    vi.mocked(loadPerson).mockResolvedValueOnce({ ok: false, kind: 'not_found' });
    expect((await loadAudit({ ...NO_FILTERS, who: PERSON_ID }, MAY)).names.who).toBeNull();
  });

  it('does not look up the directory sync', async () => {
    vi.mocked(fetchAuditEvents).mockResolvedValue(page([]));
    await loadAudit({ ...NO_FILTERS, who: 'directory' }, MAY);
    expect(loadPerson).not.toHaveBeenCalled();
  });
});
