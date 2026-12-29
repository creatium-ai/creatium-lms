import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  aCoach,
  aCourse,
  anOtherCourse,
  aPackageCourse,
  aRoleplay,
  aToolCourse,
  COURSE_ID,
} from '../../../../../../../test/courses';
import { signedInAs } from '../../../../../../../test/me';
import { renderInTheme } from '../../../../../../../test/render';
import type { Course } from '../../../../../../_api/course-shape';
import { fetchMadePicture } from '../../../../../../_api/made-pictures';
import { loadMe } from '../../../../../../_api/me';
import { loadCourseView } from '../../../_course/load';
import { FORM_COPY } from '../../../_form/form-copy';
import { noResultFrom } from '../../../_tool/tool-copy';
import EditPage from '../page';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => `/admin/courses/${COURSE_ID}/edit`,
}));
vi.mock('../../../../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../../../../_api/courses', () => ({ loadCategoryNames: async () => ['Sales'] }));
vi.mock('../../../../../../_api/made-pictures', () => ({
  fetchMadePicture: vi.fn(async () => ({
    ok: true,
    data: { available: false, state: 'none', problem: null },
  })),
}));
vi.mock('../../../_tool/silent', () => ({ loadSilentTools: async () => ['Practice coach'] }));
vi.mock('../../../_course/load', () => ({ loadCourseView: vi.fn() }));
vi.mock('../../../_actions/actions', () => ({ changeCourseAction: vi.fn() }));

const open = (course: Course = aCourse()) => {
  vi.mocked(loadCourseView).mockResolvedValue({ kind: 'course', course });
  return EditPage({ params: Promise.resolve({ id: COURSE_ID }) });
};

beforeEach(() => vi.mocked(loadMe).mockReset().mockResolvedValue(signedInAs('admin')));
afterEach(cleanup);

describe('the page that changes a course', () => {
  it('opens the form for a course the form can change', async () => {
    renderInTheme(await open());
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeTruthy();
    expect(screen.getByRole('textbox', { name: /^Address/ })).toBeTruthy();
    expect(fetchMadePicture).toHaveBeenCalledWith(COURSE_ID);
  });

  it('still opens for editing when the picture service cannot be reached', async () => {
    vi.mocked(fetchMadePicture).mockResolvedValueOnce({
      ok: false,
      kind: 'unavailable',
      reason: 'network',
    });
    renderInTheme(await open());
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeTruthy();
  });

  it.each([
    ['coach', aCoach()],
    ['roleplay', aRoleplay()],
    ['outside tool', aToolCourse()],
    ['package', aPackageCourse('cmi5')],
    ['type it does not know', anOtherCourse()],
  ])('asks for the details only for a %s', async (_kind, course) => {
    renderInTheme(await open(course));
    expect(screen.getAllByRole('textbox')).toHaveLength(3);
    expect(screen.queryByRole('textbox', { name: /^Address/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeTruthy();
  });

  it('says that a tool without a result locks the next lesson, while the order is on', async () => {
    const inOrder = { content: null, moduleCounts: { modules: 1, items: 2 }, inOrder: true };
    renderInTheme(await open(aCourse(inOrder)));
    const text = noResultFrom(['Practice coach']);
    expect(screen.getByText(text)).toBeTruthy();
    await userEvent.click(screen.getByRole('switch', { name: FORM_COPY.inOrder }));
    expect(screen.queryByText(text)).toBeNull();
  });
});
