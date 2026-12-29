import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aCourse, COURSE_ID } from '../../../../../../test/courses';
import { isMainButton, stepsShown } from '../../../../../../test/last-step';
import { anItem, moduleId, theModules } from '../../../../../../test/modules';
import { renderInTheme } from '../../../../../../test/render';
import { publishCourseAction } from '../../_actions/actions';
import { LOOK_AGAIN } from '../../_copy/reasons';
import { PublishScreen, type PublishScreenProps } from '../PublishScreen';

const router = { push: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/' }));
vi.mock('../../_actions/actions', () => ({ publishCourseAction: vi.fn() }));
const wait = vi.hoisted(() => ({ ms: 0 }));
vi.mock('../../../../_ui/double-tap', () => ({
  get DOUBLE_TAP_MS() {
    return wait.ms;
  },
}));

const PATH = `/admin/courses/${COURSE_ID}`;
const divided = aCourse({
  content: null,
  published: false,
  moduleCounts: { modules: 2, items: 2 },
});
const show = (changes: Partial<PublishScreenProps> = {}) =>
  renderInTheme(
    <PublishScreen
      course={divided}
      content={{ kind: 'modules', modules: theModules() }}
      failed={false}
      {...changes}
    />,
  );
const button = (name: string | RegExp) => screen.queryByRole('button', { name });
const press = (name: string | RegExp) => fireEvent.click(button(name) as HTMLElement);

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  vi.mocked(publishCourseAction).mockReset();
  router.push.mockReset();
  router.refresh.mockReset();
  wait.ms = 0;
});
afterEach(cleanup);

describe('the last step of a saved draft', () => {
  it('shows what learners get, and publishes it', async () => {
    vi.mocked(publishCourseAction).mockResolvedValue({ kind: 'done', state: 'published' });
    show();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Review and publish');
    expect(screen.getByRole('region', { name: 'Curriculum' })).toBeTruthy();
    press(/^Publish/);
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(`${PATH}/published`));
    expect(publishCourseAction).toHaveBeenCalledWith(COURSE_ID, true, 4);
  });

  it('leads to the course as its learners will see it, once there is a lesson', () => {
    const look = () => screen.queryByRole('link', { name: 'See it as a learner' });
    show();
    expect(look()?.getAttribute('href')).toBe(`/courses/${COURSE_ID}/preview`);
    cleanup();
    show({ content: { kind: 'modules', modules: theModules({ modules: [] }) } });
    expect(look()).toBeNull();
  });

  it('does not let the second half of a double tap publish it', async () => {
    vi.mocked(publishCourseAction).mockResolvedValue({ kind: 'done', state: 'published' });
    wait.ms = 60_000;
    show();
    press(/^Publish/);
    press(/^Save/);
    expect(publishCourseAction).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('region', { name: 'Curriculum' }));
    press(/^Publish/);
    await waitFor(() => expect(publishCourseAction).toHaveBeenCalledWith(COURSE_ID, true, 4));
  });

  it('can be left as a draft', () => {
    show();
    press(/^Save/);
    expect(router.push).toHaveBeenCalledWith(`${PATH}?added=1`);
    expect(publishCourseAction).not.toHaveBeenCalled();
  });

  it('goes back to the content', () => {
    show();
    press('Back');
    expect(router.push).toHaveBeenCalledWith(`${PATH}/content`);
  });

  it('says why when the LMS refuses', async () => {
    vi.mocked(publishCourseAction).mockResolvedValue({ kind: 'forbidden' });
    show();
    press(/^Publish/);
    await waitFor(() => expect(screen.getAllByRole('alert')[0]?.textContent).not.toBe(''));
    expect(router.push).not.toHaveBeenCalled();
  });

  it('says when someone changed the lessons, shows them, and publishes those with the next press', async () => {
    vi.mocked(publishCourseAction)
      .mockResolvedValueOnce({ kind: 'modules_changed' })
      .mockResolvedValue({ kind: 'done', state: 'published' });
    const { rerender } = show();
    press(/^Publish/);
    await waitFor(() => expect(screen.getAllByRole('alert')[0]?.textContent).toBe(LOOK_AGAIN));
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(router.push).not.toHaveBeenCalled();

    const modules = theModules({
      revision: 5,
      modules: [{ id: moduleId(1), title: 'One', items: [anItem(1, 'Added meanwhile')] }],
    });
    rerender(
      <PublishScreen course={divided} content={{ kind: 'modules', modules }} failed={false} />,
    );
    expect(screen.getByText('Added meanwhile')).toBeTruthy();
    expect(screen.getAllByRole('alert')[0]?.textContent).toBe(LOOK_AGAIN);
    press(/^Publish/);
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(`${PATH}/published`));
    expect(publishCourseAction).toHaveBeenLastCalledWith(COURSE_ID, true, 5);
  });

  it('says the same after a new course was saved and somebody changed it', () => {
    show({ failed: true, isChanged: true });
    expect(screen.getByText(LOOK_AGAIN)).toBeTruthy();
    expect(screen.queryByText(/could not be published/)).toBeNull();
  });

  it('says that a new course was saved when publishing it failed', () => {
    show({ failed: true });
    expect(screen.getByText(/saved as a draft, but it could not be published/)).toBeTruthy();
    expect(button(/^Publish/)).toBeTruthy();
  });

  it('is not published while a video has no length', () => {
    const video = {
      kind: 'video',
      url: 'https://media.example.org/a.mp4',
      file: null,
      durationSeconds: null,
      completionPercent: 90,
    } as const;
    const items = [anItem(1, 'A clip', { content: video })];
    const modules = theModules({ modules: [{ id: moduleId(1), title: 'One', items }] });
    show({ content: { kind: 'modules', modules } });
    expect(button(/^Publish/)).toBeNull();
    expect(button('Add content')).toBeNull();
    expect(isMainButton(/^Save/)).toBe(true);
    expect(stepsShown()).toEqual(['Details', 'Content', '3Review and publish']);
  });

  it('leads to its content while nothing is in it, and does not count that step as done', () => {
    const modules = theModules({ modules: [{ id: moduleId(1), title: 'One', items: [] }] });
    show({ content: { kind: 'modules', modules } });
    expect(stepsShown()).toEqual(['Details', '2Content', '3Review and publish']);
    expect(isMainButton('Add content')).toBe(true);
    expect(isMainButton(/^Save/)).toBe(false);
    press('Add content');
    expect(router.push).toHaveBeenCalledWith(`${PATH}/content`);
  });

  it('leads from a course that is not divided to the page its content is changed on', () => {
    show({ course: aCourse({ content: null, published: false }), content: { kind: 'whole' } });
    press('Add content');
    expect(router.push).toHaveBeenCalledWith(`${PATH}/edit`);
  });

  it('does not say that nothing is in it when what is in it could not be read', () => {
    show({ content: { kind: 'problem', problem: { kind: 'error', requestId: 'req-1' } } });
    expect(button('Add content')).toBeNull();
    expect(isMainButton(/^Save/)).toBe(true);
    expect(stepsShown()[1]).toBe('Content');
  });
});
