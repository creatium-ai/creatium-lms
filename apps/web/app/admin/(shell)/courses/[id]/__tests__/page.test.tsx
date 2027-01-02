import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aCoach, aCourse, aToolCourse, COURSE_ID } from '../../../../../../test/courses';
import { signedInAs } from '../../../../../../test/me';
import { theModules } from '../../../../../../test/modules';
import { renderInTheme } from '../../../../../../test/render';
import { fetchCatalogSetting } from '../../../../../_api/course-catalog';
import { fetchToolChoices } from '../../../../../_api/lti-tools';
import { loadMe } from '../../../../../_api/me';
import { loadAssigned } from '../../_assigned/load';
import { loadAssistants } from '../../_course/assistants';
import { loadCountsOf } from '../../_course/draft-counts';
import { loadCourseView } from '../../_course/load';
import { loadLearners } from '../../_learners/load';
import { loadMayRead } from '../../_mayread/load';
import { loadModules } from '../../_modules/load';
import { loadRemoved } from '../../_removed/load';
import CoursePage from '../page';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => `/admin/courses/${COURSE_ID}`,
}));
vi.mock('../../../../../_api/course-catalog', () => ({ fetchCatalogSetting: vi.fn() }));
vi.mock('../../../../../_api/lti-tools', () => ({ fetchToolChoices: vi.fn() }));
vi.mock('../../../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../_announcements/load', () => ({ loadAnnouncementsCard: () => null }));
vi.mock('../../_discussion/load', () => ({ loadDiscussionCard: () => null }));
vi.mock('../../_glossary/load', () => ({ loadGlossaryCard: () => null }));
vi.mock('../../_wiki/load', () => ({ loadWikiCard: () => null }));
vi.mock('../../_assigned/load', () => ({ loadAssigned: vi.fn() }));
vi.mock('../../_certificates/load', () => ({ loadCertificateCard: () => null }));
vi.mock('../../_grades/load', () => ({ loadGradesCard: () => null }));
vi.mock('../../_course/assistants', () => ({ loadAssistants: vi.fn() }));
vi.mock('../../_course/draft-counts', () => ({ loadCountsOf: vi.fn() }));
vi.mock('../../_course/load', () => ({ loadCourseView: vi.fn() }));
vi.mock('../../_feedback/load', () => ({ loadFeedback: vi.fn() }));
vi.mock('../../_joining/load', () => ({ loadJoining: async () => null }));
vi.mock('../../_learners/load', () => ({ loadLearners: vi.fn() }));
vi.mock('../../_mayread/load', () => ({ loadMayRead: vi.fn() }));
vi.mock('../../_modules/load', () => ({ loadModules: vi.fn() }));
vi.mock('../../_removed/load', () => ({ loadRemoved: vi.fn() }));
vi.mock('../../_skills/load', () => ({ loadSkillsCard: () => null }));
vi.mock('../../_actions/actions', () => ({}));

const open = async (query?: Record<string, string>) =>
  renderInTheme(
    await CoursePage({
      params: Promise.resolve({ id: COURSE_ID }),
      searchParams: Promise.resolve(query ?? {}),
    }),
  );
const heading = () => screen.getByRole('heading', { level: 1 }).textContent;

beforeEach(() => {
  vi.mocked(fetchCatalogSetting)
    .mockReset()
    .mockResolvedValue({ ok: true, data: { enabled: false } });
  vi.mocked(loadMe).mockReset().mockResolvedValue(signedInAs('admin'));
  vi.mocked(loadCourseView).mockResolvedValue({ kind: 'course', course: aCourse() });
  vi.mocked(loadModules).mockResolvedValue({ kind: 'whole' });
  vi.mocked(loadRemoved).mockResolvedValue(null);
  vi.mocked(loadLearners).mockResolvedValue({
    kind: 'learners',
    status: 'all',
    rows: [],
    after: null,
    next: null,
  });
});
afterEach(cleanup);

describe('the page of one course', () => {
  it('shows the enrollment switch in Details only to admins', async () => {
    vi.mocked(loadCountsOf).mockResolvedValue(null);
    const toggle = () => screen.queryByRole('switch', { name: 'Let people enroll themselves' });
    const details = async () => {
      await open();
      fireEvent.click(screen.getByRole('tab', { name: /^Details/ }));
    };
    await details();
    expect(toggle()?.getAttribute('aria-checked')).toBe('false');
    expect(fetchCatalogSetting).toHaveBeenCalledWith(COURSE_ID);
    cleanup();
    vi.mocked(loadMe).mockResolvedValue(signedInAs('author'));
    await details();
    expect(toggle()).toBeNull();
    expect(fetchCatalogSetting).toHaveBeenCalledOnce();
  });

  it('shows the groups and teams that get the course', async () => {
    vi.mocked(loadCountsOf).mockResolvedValue(null);
    vi.mocked(loadAssigned).mockResolvedValue({ kind: 'assigned', rows: [], more: false });
    await open();
    expect(heading()).toBe(aCourse().title);
    expect(screen.getByText('Assigned to')).toBeTruthy();
  });

  it.each([
    [{}, 'Course'],
    [{ status: 'late' }, 'People'],
    [{ after: 'c2' }, 'People'],
    [{ team: COURSE_ID }, 'People'],
  ])('opens for %j at %s, with the learners it asks for', async (query, tab) => {
    vi.mocked(loadCountsOf).mockResolvedValue(null);
    vi.mocked(loadAssigned).mockResolvedValue({ kind: 'assigned', rows: [], more: false });
    await open(query as Record<string, string>);
    expect(screen.getByRole('tab', { selected: true }).textContent).toBe(tab);
    const { after, status, team } = query as Record<string, string>;
    const among = team ? { kind: 'team', id: team } : null;
    expect(loadLearners).toHaveBeenLastCalledWith(COURSE_ID, after, status, among);
  });

  it('says who does not see a draft, but not to someone who may not read that', async () => {
    const course = aCourse({ published: false });
    vi.mocked(loadCourseView).mockResolvedValue({ kind: 'course', course });
    vi.mocked(loadAssigned).mockResolvedValue({ kind: 'assigned', rows: [], more: false });
    vi.mocked(loadCountsOf).mockReset().mockResolvedValue({ learners: 2, completed: 0 });
    await open();
    expect(screen.getByText('Not visible to 2 learners.')).toBeTruthy();
    cleanup();
    vi.mocked(loadMe).mockResolvedValue(signedInAs('author'));
    await open();
    expect(screen.queryByText(/Not visible/)).toBeNull();
    expect(loadCountsOf).toHaveBeenCalledTimes(1);
  });

  it('says of a coach that is a draft both who does not see it and what it may read', async () => {
    const course = aCoach({ published: false });
    vi.mocked(loadCourseView).mockResolvedValue({ kind: 'course', course });
    vi.mocked(loadAssigned).mockResolvedValue({ kind: 'assigned', rows: [], more: false });
    vi.mocked(loadCountsOf).mockResolvedValue({ learners: 2, completed: 0 });
    vi.mocked(loadMayRead).mockResolvedValueOnce({
      kind: 'item',
      item: { id: course.id, title: course.title, kind: 'coach', allowed: ['role'] },
    });
    await open();
    expect(screen.getByText('Not visible to 2 learners.')).toBeTruthy();
    expect(screen.getByText('May read: job role')).toBeTruthy();
  });

  it('reads the outside tools only for a course that opens one', async () => {
    vi.mocked(fetchToolChoices).mockResolvedValue({ ok: true, data: { items: [] } });
    vi.mocked(loadAssigned).mockResolvedValue({ kind: 'assigned', rows: [], more: false });
    await open();
    expect(fetchToolChoices).not.toHaveBeenCalled();
    cleanup();
    vi.mocked(loadCourseView).mockResolvedValue({ kind: 'course', course: aToolCourse() });
    await open();
    fireEvent.click(screen.getByRole('tab', { name: /^Details/ }));
    fireEvent.click(screen.getByRole('button', { name: /^More: / }));
    expect(screen.getByRole('menuitem', { name: 'Change tool' })).toBeTruthy();
    expect(fetchToolChoices).toHaveBeenCalledTimes(1);
  });

  it('offers the assistants that can change the course beside editing it by hand', async () => {
    const course = aCourse({ published: false, moduleCounts: { modules: 2, items: 2 } });
    vi.mocked(loadCourseView).mockResolvedValue({ kind: 'course', course });
    vi.mocked(loadModules).mockResolvedValue({ kind: 'modules', modules: theModules() });
    vi.mocked(loadAssigned).mockResolvedValue({ kind: 'assigned', rows: [], more: false });
    vi.mocked(loadAssistants).mockResolvedValueOnce({
      url: 'https://learn.example.org/mcp',
      assistants: ['claude'],
    });
    await open();
    expect(screen.getByRole('button', { name: 'Edit with Claude' })).toBeTruthy();
    expect(loadAssistants).toHaveBeenCalledWith(course);
  });

  it('leads to the lessons that were taken out of it', async () => {
    const course = aCourse({ published: false, moduleCounts: { modules: 2, items: 2 } });
    vi.mocked(loadCourseView).mockResolvedValue({ kind: 'course', course });
    vi.mocked(loadModules).mockResolvedValue({ kind: 'modules', modules: theModules() });
    vi.mocked(loadAssigned).mockResolvedValue({ kind: 'assigned', rows: [], more: false });
    const times = { removedAt: '2026-03-01T10:00:00Z', keptUntil: '2026-03-31T10:00:00Z' };
    const lesson = { id: COURSE_ID, title: 'Ladders', kind: 'page', started: false } as const;
    const lessons = [{ ...lesson, ...times, removal: '2026-03-01T10:00:00.000000Z' }];
    vi.mocked(loadRemoved).mockResolvedValueOnce({ lessons, next: null });
    await open();
    expect(screen.getByRole('button', { name: 'Removed lessons' })).toBeTruthy();
    expect(loadRemoved).toHaveBeenCalledWith(course);
  });

  it('says the course is gone when it was deleted between the reads', async () => {
    vi.mocked(loadAssigned).mockResolvedValue({ kind: 'missing' });
    await open();
    expect(heading()).toBe('This course does not exist');
  });
});
