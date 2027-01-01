import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aCourse, COURSE_ID } from '../../../../../../../test/courses';
import { signedInAs } from '../../../../../../../test/me';
import { aPage, anItem, theModules } from '../../../../../../../test/modules';
import { renderInTheme } from '../../../../../../../test/render';
import { fetchModules, type ModulesResult } from '../../../../../../_api/course-modules';
import { loadMe } from '../../../../../../_api/me';
import { publishCourseAction } from '../../../_actions/actions';
import { MARK_COPY } from '../../../_copy/courses';
import { LOOK_AGAIN, UNREAD } from '../../../_copy/reasons';
import { loadCourseView } from '../../../_course/load';
import PublishPage from '../page';

const router = { push: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/',
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));
vi.mock('../../../../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../../../../_api/course-modules', async (original) => ({
  ...(await original<object>()),
  fetchModules: vi.fn(),
}));
vi.mock('../../../_course/load', () => ({ loadCourseView: vi.fn() }));
vi.mock('../../../../../_ui/double-tap', () => ({ DOUBLE_TAP_MS: 0 }));
vi.mock('../../../_actions/actions', () => ({ publishCourseAction: vi.fn() }));

/** A draft of one part, which was never divided: the page reads it first, and its modules then. */
const course = aCourse({ published: false, content: aPage('link-a') });
/** What the second read finds of it. */
const onePart = (page: string, revision: number): ModulesResult => {
  const items = [anItem(1, course.title, { content: aPage(page) })];
  const modules = [{ id: COURSE_ID, title: null, items }];
  return { ok: true, data: theModules({ revision, modules }) };
};
const NO_ANSWER = { ok: false, kind: 'unavailable', reason: 'network' } as const;

const open = async (kept?: string) =>
  renderInTheme(
    await PublishPage({
      params: Promise.resolve({ id: COURSE_ID }),
      searchParams: Promise.resolve({ kept }),
    }),
  );
const publish = () => screen.queryByRole('button', { name: /^Publish/ });
const link = (page: string) => screen.queryByRole('link', { name: new RegExp(page) });

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  vi.mocked(loadMe).mockResolvedValue(signedInAs('author'));
  vi.mocked(loadCourseView).mockResolvedValue({ kind: 'course', course });
  vi.mocked(fetchModules).mockReset().mockResolvedValue(onePart('link-b', 2));
  vi.mocked(publishCourseAction).mockReset();
  vi.mocked(publishCourseAction).mockResolvedValue({ kind: 'done', state: 'published' });
});
afterEach(cleanup);

describe.each([
  ['1', MARK_COPY.kept],
  ['changed', LOOK_AGAIN],
] as const)('returning to review with kept=%s', (kept, message) => {
  it('goes straight to the published course when another editor published it', async () => {
    vi.mocked(loadCourseView).mockResolvedValue({
      kind: 'course',
      course: { ...course, published: true },
    });
    await expect(open(kept)).rejects.toThrow(
      new Error(`REDIRECT /admin/courses/${COURSE_ID}/published`),
    );
    expect(fetchModules).not.toHaveBeenCalled();
    expect(publishCourseAction).not.toHaveBeenCalled();
  });

  it('still shows the recovery message and publish button on a draft', async () => {
    await open(kept);
    expect(screen.getByText(message)).toBeTruthy();
    expect(publish()).toBeTruthy();
    expect(publishCourseAction).not.toHaveBeenCalled();
  });
});

describe('the last step of a draft of one part', () => {
  it('shows the lesson that is published, also when it changed between the two reads', async () => {
    await open();
    expect(link('link-b')).toBeTruthy();
    expect(link('link-a')).toBeNull();
    fireEvent.click(publish() as HTMLElement);
    await waitFor(() => expect(publishCourseAction).toHaveBeenCalledWith(COURSE_ID, true, 2));
  });

  it.each<[string, ModulesResult]>([
    ['no answer came', NO_ANSWER],
    ['the LMS failed', { ok: false, kind: 'error', requestId: 'req-7' }],
    ['the answer made no sense', { ok: false, kind: 'unreadable', requestId: null }],
  ])(
    'cannot be published while its lesson is not read, as %s, and says so',
    async (_why, answer) => {
      vi.mocked(fetchModules).mockResolvedValue(answer);
      await open();
      expect(publish()).toBeNull();
      expect(screen.getByText(UNREAD)).toBeTruthy();
      expect(link('link-a')).toBeNull();
      expect(screen.getByText('Lessons').nextSibling?.textContent).toBe('1');
      expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
      expect(screen.getByRole('button', { name: /^Save/ })).toBeTruthy();
    },
  );

  it('is published as before by an older LMS that has no such read', async () => {
    vi.mocked(fetchModules).mockResolvedValue({ ok: false, kind: 'not_found' });
    await open();
    expect(link('link-a')).toBeTruthy();
    expect(screen.queryByText(UNREAD)).toBeNull();
    fireEvent.click(publish() as HTMLElement);
    await waitFor(() =>
      expect(publishCourseAction).toHaveBeenCalledWith(COURSE_ID, true, undefined),
    );
  });
});
