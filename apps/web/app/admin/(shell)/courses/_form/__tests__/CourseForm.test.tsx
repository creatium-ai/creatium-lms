import { DELETED_COURSES_COUNT } from '@open-lms/contracts';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aCourse, anUploadedVideo } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { changeCourseAction, sendPictureAction } from '../../_actions/actions';
import type { SaveResult } from '../../_actions/change';
import { CONTENT_COPY as LEAVE } from '../../_modules/content-copy';
import { EMPTY_FORM } from '../course-form';
import { seenFormOf } from '../seen-form';
import { CourseForm } from '../CourseForm';
import { FIELD_ERRORS } from '../form-copy';
import type { SavedCourse } from '../useSavedCover';
import { PAGE_COPY } from '../video-page';
import { shrink } from '../../../brand/_screen/shrink';
import { COVER_COPY } from '../../_cover/cover-copy';
import { choicesOf, defaultPhotoOf } from '../../_cover/picture';

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/admin/courses/1/edit',
}));
vi.mock('../../_actions/actions', () => ({
  changeCourseAction: vi.fn(),
  sendPictureAction: vi.fn(),
}));

vi.mock('../../../brand/_screen/shrink', () => ({ shrink: vi.fn() }));

const ID = '22222222-2222-4222-8222-222222222201';
const SAVED = '2026-12-01T08:00:00.000Z';
const WATCH = 'https://www.youtube.com/watch?v=abcDEF123_-';
const field = (name: string) => screen.getByRole('textbox', { name: new RegExp(`^${name}`) });
const fill = (box: HTMLElement, value: string) => fireEvent.change(box, { target: { value } });

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe('changing a course', () => {
  const change = (published: boolean, url = 'https://m.example.org/a.mp4') =>
    renderInTheme(
      <CourseForm
        course={{ id: ID, title: 'Price talk', thumbnailUrl: null, updatedAt: SAVED }}
        rules={{ needsLength: published }}
        file={null}
        initial={{
          ...EMPTY_FORM,
          title: 'Price talk',
          kind: 'video',
          url,
        }}
      />,
    );

  it('keeps a published video from losing its length', async () => {
    change(true);
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(screen.getByText(FIELD_ERRORS.lengthNeeded)).toBeTruthy();
    expect(changeCourseAction).not.toHaveBeenCalled();
  });

  it('saves edits while a picture is being made without an order on this page', async () => {
    const course = anUploadedVideo();
    vi.mocked(changeCourseAction).mockResolvedValue({ kind: 'saved', id: course.id });
    renderInTheme(
      <CourseForm
        {...seenFormOf(course)}
        madePicture={{ available: true, state: 'making', problem: null }}
      />,
    );
    expect(screen.queryByText(/Stay on this page until the picture is ready/)).toBeNull();
    fill(field('Course name'), 'Updated title');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(changeCourseAction).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith('/admin/courses/' + course.id + '?changed=1'),
    );
  });

  it('keeps edits on the page while a picture is being made, even on form submission', () => {
    renderInTheme(
      <CourseForm
        {...seenFormOf(anUploadedVideo())}
        madePicture={{ available: true, state: 'making', problem: null, orderId: ID }}
      />,
    );
    fill(field('Course name'), 'Updated title');
    const save = screen.getByRole<HTMLButtonElement>('button', { name: 'Save changes' });
    expect(save.disabled).toBe(true);
    expect(screen.getByText(/Stay on this page until the picture is ready/)).toBeTruthy();
    fireEvent.submit(screen.getByRole('form'));
    expect(changeCourseAction).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
  });

  it('sends the name alone when only that changed, and goes back to the course', async () => {
    vi.mocked(changeCourseAction).mockResolvedValue({ kind: 'saved', id: ID });
    change(false);
    fill(field('Course name'), 'Price talks');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(changeCourseAction).toHaveBeenCalledWith(ID, {
      values: expect.objectContaining({ title: 'Price talks', kind: 'video' }) as unknown,
      rules: { needsLength: false, contentFixed: true },
      shownPhoto: expect.any(String) as unknown,
      shownCategory: '',
      opened: expect.any(Object) as unknown,
    });
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(`/admin/courses/${ID}?changed=1`));
  });

  it('asks for no length while an uploaded file stays, and for one once an address replaces it', async () => {
    vi.mocked(changeCourseAction).mockResolvedValue({ kind: 'saved', id: ID });
    const course = anUploadedVideo();
    renderInTheme(<CourseForm {...seenFormOf(course)} />);
    expect(screen.queryByRole('textbox', { name: 'Minutes' })).toBeNull();
    fill(field('Address'), 'https://m.example.org/b.mp4');
    expect(field('Minutes')).toBeTruthy();
    fill(field('Address'), '');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    const values = expect.objectContaining({ url: '', kind: 'video' }) as unknown;
    expect(changeCourseAction).toHaveBeenCalledWith(course.id, {
      values,
      rules: { ...seenFormOf(course).rules, contentFixed: true },
      shownCategory: '',
      opened: expect.any(Object) as unknown,
    });
  });

  it('sends what the course opens when that changed', async () => {
    vi.mocked(changeCourseAction).mockResolvedValue({ kind: 'saved', id: ID });
    change(false);
    fill(field('Address'), 'https://m.example.org/b.mp4');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(changeCourseAction).toHaveBeenCalledWith(ID, {
      values: expect.objectContaining({ url: 'https://m.example.org/b.mp4' }) as unknown,
      rules: { needsLength: false },
      shownCategory: '',
      opened: expect.any(Object) as unknown,
    });
  });

  it('tells which category it opened with, so an untouched one is not sent', async () => {
    vi.mocked(changeCourseAction).mockResolvedValue({ kind: 'saved', id: ID });
    const course = { ...aCourse(), category: 'Sales' };
    renderInTheme(<CourseForm {...seenFormOf(course)} />);
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(changeCourseAction).toHaveBeenCalledWith(
      course.id,
      expect.objectContaining({ shownCategory: 'Sales' }),
    );
  });

  it('names what is wrong, goes to the first field, and sends nothing', async () => {
    change(false);
    fill(field('Course name'), ' ');
    fill(field('Address'), 'learn.example.org');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(screen.getByText(FIELD_ERRORS.titleNeeded)).toBeTruthy();
    expect(screen.getByText(FIELD_ERRORS.url)).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(field('Course name')));
    expect(changeCourseAction).not.toHaveBeenCalled();
  });

  it('keeps all of a pasted address that is too long, says so and saves nothing', async () => {
    change(false);
    const pasted = `https://m.example.org/${'a'.repeat(3000)}.mp4`;
    await userEvent.clear(field('Address'));
    await userEvent.paste(pasted);
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect((field('Address') as HTMLInputElement).value).toBe(pasted);
    expect(screen.getByText(FIELD_ERRORS.urlTooLong)).toBeTruthy();
    expect(changeCourseAction).not.toHaveBeenCalled();
  });

  it('warns about a video address a browser may refuse', () => {
    change(false);
    fill(field('Address'), 'http://media.example.org/a.mp4');
    expect(screen.getByText(/may refuse to play it here/)).toBeTruthy();
  });

  it('does not take a video page for a file, and makes it a link in one press', async () => {
    vi.mocked(changeCourseAction).mockResolvedValue({ kind: 'saved', id: ID });
    change(false);
    fill(field('Address'), WATCH);
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(screen.getByText(PAGE_COPY.refused)).toBeTruthy();
    expect(changeCourseAction).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: PAGE_COPY.link }));
    expect(screen.queryByText(PAGE_COPY.refused)).toBeNull();
    expect(screen.queryByText(PAGE_COPY.note)).toBeNull();
    expect(document.activeElement).toBe(field('Address'));
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(changeCourseAction).toHaveBeenCalledWith(ID, {
      values: expect.objectContaining({ title: 'Price talk', kind: 'link', url: WATCH }) as unknown,
      rules: { needsLength: false },
      shownCategory: '',
      opened: expect.any(Object) as unknown,
    });
  });

  it('still saves the name of a course that has a video page as its file', async () => {
    vi.mocked(changeCourseAction).mockResolvedValue({ kind: 'saved', id: ID });
    change(false, WATCH);
    expect(screen.getByText(PAGE_COPY.note)).toBeTruthy();
    fill(field('Course name'), 'Price talks');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(changeCourseAction).toHaveBeenCalledWith(ID, {
      values: expect.objectContaining({ kind: 'video', url: WATCH }) as unknown,
      rules: { needsLength: false, contentFixed: true },
      shownPhoto: expect.any(String) as unknown,
      shownCategory: '',
      opened: expect.any(Object) as unknown,
    });
  });

  it('has the way to the deleted courses when the storage is full', async () => {
    const why = `Your storage is full. ${DELETED_COURSES_COUNT}`;
    vi.mocked(changeCourseAction).mockResolvedValue({ kind: 'no_picture', why });
    change(false);
    fill(field('Course name'), 'Price talks');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    const link = await screen.findByRole('link', { name: 'See deleted courses' });
    expect(link.closest('[role="alert"]')?.textContent).toContain(why);
  });

  it('says why a change of type was refused', async () => {
    vi.mocked(changeCourseAction).mockResolvedValue({ kind: 'conflict' });
    change(false);
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(
      /type cannot change once people have started/,
    );
  });

  it('asks a course with a package for its details only', async () => {
    vi.mocked(changeCourseAction).mockResolvedValue({ kind: 'saved', id: ID });
    renderInTheme(
      <CourseForm
        course={{ id: ID, title: 'Data safety', thumbnailUrl: null, updatedAt: SAVED }}
        rules={{ contentFixed: true, needsLength: true }}
        file={null}
        initial={{ ...EMPTY_FORM, title: 'Data safety' }}
      />,
    );
    expect(screen.getAllByRole('textbox')).toHaveLength(3);
    expect(screen.queryByRole('radio', { name: /page|video/ })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(changeCourseAction).toHaveBeenCalled();
  });
});

describe('leaving the form', () => {
  const PAGE = `/admin/courses/${ID}`;
  const show = () =>
    renderInTheme(
      <CourseForm
        course={{ id: ID, title: 'Price talk', thumbnailUrl: null, updatedAt: SAVED }}
        rules={{ contentFixed: true }}
        file={null}
        initial={{ ...EMPTY_FORM, title: 'Price talk', description: 'How to talk about price.' }}
      />,
    );
  const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));
  const cancel = () => screen.getByRole('link', { name: 'Cancel' });
  const question = () => screen.queryByRole('alertdialog');
  const asksOnReload = (): boolean => {
    const leaving = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(leaving);
    return leaving.defaultPrevented;
  };
  const type = (value: string) => fill(field('Description'), value);
  // jsdom cannot follow a link, so one that is let through is stopped after the page saw it.
  const stop = (event: Event) =>
    (event.target as Element).closest('a') ? event.preventDefault() : undefined;
  beforeEach(() => window.addEventListener('click', stop));
  afterEach(() => window.removeEventListener('click', stop));

  it('asks nothing while nothing is typed, or once it is typed back', () => {
    show();
    fireEvent.click(cancel());
    expect(question()).toBeNull();
    expect(asksOnReload()).toBe(false);
    type('Something else');
    type('How to talk about price.');
    fireEvent.click(cancel());
    expect(question()).toBeNull();
    expect(asksOnReload()).toBe(false);
  });

  it.each(['Cancel', 'Courses'])('asks before %s loses what was typed', async (name) => {
    show();
    type('Something else');
    expect(asksOnReload()).toBe(true);
    const link = screen.getByRole('link', { name });
    fireEvent.click(link);
    expect(screen.getByRole('alertdialog', { name: LEAVE.leaveTitle })).toBeTruthy();
    expect(router.push).not.toHaveBeenCalled();
    await press(LEAVE.leave);
    expect(router.push).toHaveBeenCalledExactlyOnceWith(link.getAttribute('href'));
  });

  it('goes back to the link and keeps the text when the answer is to stay', async () => {
    show();
    type('Something else');
    cancel().focus();
    fireEvent.click(cancel());
    await press(LEAVE.stay);
    await waitFor(() => expect(question()).toBeNull());
    expect(document.activeElement).toBe(cancel());
    expect((field('Description') as HTMLTextAreaElement).value).toBe('Something else');
    expect(router.push).not.toHaveBeenCalled();
  });

  it('asks nothing once it is saved', async () => {
    vi.mocked(changeCourseAction).mockResolvedValue({ kind: 'saved', id: ID });
    show();
    type('Something else');
    await press('Save changes');
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(`${PAGE}?changed=1`));
    expect(asksOnReload()).toBe(false);
    fireEvent.click(cancel());
    expect(question()).toBeNull();
  });

  it('still asks, with the text there, after a save that failed', async () => {
    vi.mocked(changeCourseAction).mockResolvedValue({ kind: 'unreachable' });
    show();
    type('Something else');
    await press('Save changes');
    await waitFor(() => expect(screen.getByRole('alert').textContent).not.toBe(''));
    expect((field('Description') as HTMLTextAreaElement).value).toBe('Something else');
    expect(asksOnReload()).toBe(true);
    fireEvent.click(cancel());
    expect(question()).toBeTruthy();
  });

  it('stays away when someone left while it was being saved', async () => {
    let answer: (result: SaveResult) => void = () => undefined;
    vi.mocked(changeCourseAction).mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    show();
    type('Something else');
    await press('Save changes');
    fireEvent.click(screen.getByRole('link', { name: 'Courses' }));
    expect(screen.getByRole('alertdialog', { name: LEAVE.leaveSavingTitle })).toBeTruthy();
    await press(LEAVE.leave);
    await act(async () => answer({ kind: 'saved', id: ID }));
    expect(router.push).toHaveBeenCalledExactlyOnceWith('/admin/courses');
  });
});

describe('changing the picture of a course', () => {
  const PICTURE = { contentType: 'image/png', data: 'AAAA' } as const;
  const NONE = { id: ID, title: 'Price talk', thumbnailUrl: null, updatedAt: SAVED };
  const show = (course: SavedCourse = NONE) =>
    renderInTheme(
      <CourseForm
        course={course}
        rules={{ contentOptional: true }}
        file={null}
        initial={{ ...EMPTY_FORM, title: course.title }}
      />,
    );
  const save = () => userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  const sentPhotos = () =>
    vi
      .mocked(changeCourseAction)
      .mock.calls.map(
        ([, input]) => (input as { values: { coverPhoto: string } }).values.coverPhoto,
      );
  const upload = async (container: HTMLElement) => {
    vi.mocked(shrink).mockResolvedValue(PICTURE);
    const input = container.querySelector<HTMLInputElement>('input[type=file]');
    await userEvent.upload(
      input as HTMLInputElement,
      new File(['x'], 'me.png', { type: 'image/png' }),
    );
  };

  const change = () =>
    fireEvent.click(screen.getByRole('button', { name: COVER_COPY.changeLabel }));

  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
    vi.mocked(changeCourseAction).mockResolvedValue({ kind: 'saved', id: ID });
  });

  it('starts from the one it has, and sends another photo with the rest', async () => {
    show({ ...NONE, coverPhoto: 'desk-sunset' });
    change();
    const [chosen] = screen.getAllByRole<HTMLInputElement>('radio').filter((one) => one.checked);
    expect(chosen?.getAttribute('aria-label')).toContain('city at sunset');
    const other = choicesOf(NONE.title, 'desk-sunset').find(({ name }) => name !== 'desk-sunset');
    await userEvent.click(screen.getByRole('radio', { name: new RegExp(`^${other?.shows}`) }));
    await save();
    expect(sentPhotos()).toEqual([other?.name]);
  });

  it('stays the same when a course nobody chose one for gets a new name', async () => {
    show();
    fill(field('Course name'), 'A quite different name');
    await save();
    // Apart from a chosen one, so that it never takes the place of a picture added meanwhile.
    const shownPhoto = defaultPhotoOf('Price talk')?.name;
    expect(changeCourseAction).toHaveBeenCalledWith(ID, expect.objectContaining({ shownPhoto }));
    expect(sentPhotos()).toEqual(['']);
  });

  it('is not touched by a new name when the course has its own', async () => {
    show({ ...NONE, coverVersion: 'a-version' });
    fill(field('Course name'), 'A quite different name');
    await save();
    expect(sentPhotos()).toEqual(['']);
    expect(sendPictureAction).not.toHaveBeenCalled();
  });

  it('sends an uploaded one after the rest, and offers it again when only that failed', async () => {
    vi.mocked(sendPictureAction).mockResolvedValueOnce({ kind: 'failed', requestId: null });
    const { container } = show();
    change();
    await upload(container);
    expect(screen.getByRole<HTMLInputElement>('radio', { name: COVER_COPY.own }).checked).toBe(
      true,
    );
    await save();
    expect(await screen.findByText(/saved, but not the picture/)).toBeTruthy();
    expect(router.push).not.toHaveBeenCalled();

    vi.mocked(sendPictureAction).mockResolvedValueOnce({ kind: 'saved', id: ID });
    await save();
    expect(sendPictureAction).toHaveBeenLastCalledWith(ID, { ...PICTURE, coverVersion: null });
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(`/admin/courses/${ID}?changed=1`));
  });

  it('is waited for while it is made smaller, then saved with the rest', async () => {
    vi.mocked(sendPictureAction).mockResolvedValue({ kind: 'saved', id: ID });
    const { container } = show();
    change();
    let answer: (picture: typeof PICTURE | null) => void = () => undefined;
    const slow = () =>
      vi.mocked(shrink).mockReturnValueOnce(
        new Promise((resolve) => {
          answer = resolve;
        }),
      );
    const choose = () =>
      fireEvent.change(container.querySelector('input[type=file]') as HTMLInputElement, {
        target: { files: [new File(['x'], 'large.png', { type: 'image/png' })] },
      });
    const isBusy = () =>
      screen.getByRole('button', { name: 'Save changes' }).getAttribute('aria-busy') === 'true';
    const submit = () =>
      fireEvent.submit(screen.getByRole('form', { name: `Change ${NONE.title}` }));

    slow();
    choose();
    expect(isBusy()).toBe(true);
    await save();
    submit();
    expect(changeCourseAction).not.toHaveBeenCalled();
    // The press on "Save changes" closed the pictures; what is wrong is still said.
    await act(async () => answer(null));
    expect(screen.getByText(COVER_COPY.unreadable)).toBeTruthy();
    expect(isBusy()).toBe(false);

    change();
    slow();
    choose();
    await act(async () => answer(PICTURE));
    expect(isBusy()).toBe(false);
    await save();
    await waitFor(() =>
      expect(sendPictureAction).toHaveBeenCalledWith(ID, { ...PICTURE, coverVersion: null }),
    );
  });
});
