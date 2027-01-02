import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aCourse, COURSE_ID } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { zipFile } from '../../../../../../test/zip';
import { CourseFileScreen } from '../CourseFileScreen';
import { lookAtFile } from '../look';
import { sendCourseFile, type FileEnd } from '../send';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/',
}));
vi.mock('../look', () => ({ lookAtFile: vi.fn() }));
vi.mock('../send', () => ({ sendCourseFile: vi.fn() }));

const COURSE = aCourse({ published: false, content: null, moduleCounts: { modules: 2, items: 3 } });
const FILE = zipFile(['course.json']);
// Files can be read this way in every browser, and not in jsdom.
Blob.prototype.arrayBuffer ??= function (this: Blob) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.readAsArrayBuffer(this);
  });
};

/** Sending that waits for the test. */
function sending() {
  const hold: {
    sent: (bytes: number) => void;
    end: (end: FileEnd) => void;
    signal?: AbortSignal;
  } = { sent: () => undefined, end: () => undefined };
  vi.mocked(sendCourseFile).mockImplementation((_file, onSent, signal) => {
    Object.assign(hold, { sent: onSent, signal });
    return new Promise((resolve) => (hold.end = resolve));
  });
  return hold;
}

async function choose(container: HTMLElement, file = FILE): Promise<void> {
  const picker = container.querySelector('input[type="file"]') as HTMLInputElement;
  await act(async () => {
    fireEvent.change(picker, { target: { files: [file] } });
  });
}

async function made(toolsLeftOut: { module: string | null; title: string }[], course = COURSE) {
  vi.mocked(sendCourseFile).mockResolvedValue({ ok: true, made: { course, toolsLeftOut } });
  const { container } = renderInTheme(<CourseFileScreen />);
  await choose(container);
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(lookAtFile).mockResolvedValue(null);
});
afterEach(cleanup);

describe('making a course from a file', () => {
  it('shows how far it is, that the course is being made, and the way to it', async () => {
    const hold = sending();
    const { container } = renderInTheme(<CourseFileScreen />);
    expect(screen.getByText('A zip of up to 512 MB.')).toBeTruthy();
    await choose(container);
    act(() => hold.sent(FILE.size / 2));
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('50');
    act(() => hold.sent(FILE.size));
    expect(screen.getByRole('heading', { name: 'Making the course' })).toBeTruthy();
    await act(async () => hold.end({ ok: true, made: { course: COURSE, toolsLeftOut: [] } }));
    const done = screen.getByRole('heading', { name: 'The course is saved as a draft' });
    expect(document.activeElement).toBe(done);
    expect(screen.getByText('2 modules, 3 lessons')).toBeTruthy();
    expect(screen.getByText('Look it over, then publish it.')).toBeTruthy();
    expect(screen.getByText(/only for some people are open to everyone/)).toBeTruthy();
    expect(screen.queryByText(/Nobody is enrolled/)).toBeNull();
    const link = screen.getByRole('link', { name: 'Go to the course' });
    expect(link.getAttribute('href')).toBe(`/admin/courses/${COURSE_ID}`);
    expect(screen.queryByText(/outside tool/)).toBeNull();
  });

  it('names the lessons that opened a tool, and where they were', async () => {
    await made([
      { module: 'Practice', title: 'Ask the tool' },
      { module: 'Test', title: 'Ask the tool' },
    ]);
    expect(screen.getByText(/are not in the course/)).toBeTruthy();
    const names = screen.getAllByRole('listitem').map(({ textContent }) => textContent);
    expect(names.filter((name) => name?.startsWith('Ask'))).toEqual([
      'Ask the tool, in Practice',
      'Ask the tool, in Test',
    ]);
  });

  it('names the sessions whose dates came without their meeting room', async () => {
    const roomsLeftOut = [{ module: 'Practice', title: 'Ask us anything' }];
    const done = { course: COURSE, toolsLeftOut: [], roomsLeftOut };
    vi.mocked(sendCourseFile).mockResolvedValue({ ok: true, made: done });
    const { container } = renderInTheme(<CourseFileScreen />);
    await choose(container);
    expect(screen.getByText(/Give each a place or a link/)).toBeTruthy();
    expect(screen.getByText('Ask us anything, in Practice')).toBeTruthy();
    expect(screen.queryByText(/outside tool/)).toBeNull();
  });

  it('says that a course that was a tool has no content yet', async () => {
    await made([{ module: null, title: 'The tool' }], aCourse({ content: null }));
    expect(screen.getByText(/the course has no content yet/)).toBeTruthy();
  });

  it('sends nothing that is not the file of a course, and says why', async () => {
    const { container } = renderInTheme(<CourseFileScreen />);
    vi.mocked(lookAtFile).mockResolvedValue('package');
    await choose(container);
    expect(sendCourseFile).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'course.zip was not added' })).toBeTruthy();
    expect(screen.getByText(/It is a SCORM or cmi5 package/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Choose a file' })).toBeTruthy();
  });

  it('says why the LMS took no course from it, and takes another file', async () => {
    vi.mocked(sendCourseFile).mockResolvedValue({
      ...{ ok: false, code: 'package_refused' },
      problems: ['pages/1.json'],
    });
    const { container } = renderInTheme(<CourseFileScreen />);
    await choose(container);
    expect(screen.getByText(/What is wrong is in pages\/1\.json\./)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Choose a file' })).toBeTruthy();
  });

  it('does not say that nothing was made when it cannot know', async () => {
    const hold = sending();
    const { container } = renderInTheme(<CourseFileScreen />);
    await choose(container);
    act(() => hold.sent(FILE.size));
    await act(async () => hold.end({ ok: false, code: 'unreachable', problems: [] }));
    const title = 'It is not clear whether course.zip was added';
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: title }));
    expect(screen.queryByText('course.zip was not added')).toBeNull();
  });

  it('retries a server error with the same key and shows the current publication status', async () => {
    const course = { ...COURSE, published: true };
    vi.mocked(sendCourseFile)
      .mockResolvedValueOnce({ ok: false, code: 'internal', problems: [] })
      .mockResolvedValueOnce({ ok: true, made: { course, toolsLeftOut: [] } });
    const { container } = renderInTheme(<CourseFileScreen />);
    await choose(container);
    const title = 'It is not clear whether course.zip was added';
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: title }));
    expect(screen.getByText(/Choose the same file again on this page/)).toBeTruthy();
    await choose(container);
    const keys = vi.mocked(sendCourseFile).mock.calls.map(([{ key }]) => key);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toMatch(/^[\da-f-]{36}$/);
    expect(keys[1]).toBe(keys[0]);
    expect(screen.getByRole('heading', { name: 'The course is published' })).toBeTruthy();
    expect(screen.queryByText(/Nobody is enrolled|then publish it/)).toBeNull();
  });

  it('warns about duplicates both after a lost answer and on returning to the page', async () => {
    const hold = sending();
    const { container, unmount } = renderInTheme(<CourseFileScreen />);
    await choose(container);
    act(() => hold.sent(FILE.size));
    await act(async () => hold.end({ ok: false, code: 'unreachable', problems: [] }));
    expect(screen.getByText(/If you leave or reload, check Courses/)).toBeTruthy();
    unmount();
    renderInTheme(<CourseFileScreen />);
    expect(screen.getByText(/check Courses first to avoid a duplicate/)).toBeTruthy();
  });

  it('sends a file again as the same try until its course is there', async () => {
    const answers: FileEnd[] = [
      { ok: false, code: 'unreachable', problems: [] },
      { ok: true, made: { course: COURSE, toolsLeftOut: [] } },
      { ok: false, code: 'conflict', problems: ['query.key'] },
      { ok: false, code: 'unreachable', problems: [] },
    ];
    answers.forEach((answer) => vi.mocked(sendCourseFile).mockResolvedValueOnce(answer));
    const { container, unmount } = renderInTheme(<CourseFileScreen />);
    // Chosen anew it is another object, and still the same file.
    await choose(container);
    const { name, lastModified } = FILE;
    await choose(container, new File([FILE], name, { lastModified }));
    await vi.waitFor(() => expect(sendCourseFile).toHaveBeenCalledTimes(2));
    const keys = () => vi.mocked(sendCourseFile).mock.calls.map(([{ key }]) => key);
    expect(keys()[0]).toMatch(/^[\da-f-]{36}$/);
    expect(keys()[1]).toBe(keys()[0]);
    unmount();
    const second = renderInTheme(<CourseFileScreen />);
    await choose(second.container);
    // Its course was deleted, so the next one is a new try.
    await choose(second.container);
    vi.mocked(sendCourseFile).mockResolvedValue(answers[0] as FileEnd);
    await choose(second.container, zipFile(['course.json', 'pages/1.json']));
    expect(new Set(keys()).size).toBe(4);
  });

  it('takes another file for another try, also when its name, size and time are the same', async () => {
    const unreachable = { ok: false, code: 'unreachable', problems: [] } as const;
    vi.mocked(sendCourseFile).mockResolvedValue({ ...unreachable, problems: [] });
    const { container } = renderInTheme(<CourseFileScreen />);
    const from = (page: string) =>
      new File([zipFile(['course.json', page])], 'course.zip', { lastModified: 1 });
    const [one, two] = [from('pages/1.json'), from('pages/2.json')];
    expect(one.size).toBe(two.size);
    await choose(container, one);
    await vi.waitFor(() => expect(sendCourseFile).toHaveBeenCalledTimes(1));
    await choose(container, two);
    await vi.waitFor(() => expect(sendCourseFile).toHaveBeenCalledTimes(2));
    const [first, second] = vi.mocked(sendCourseFile).mock.calls.map(([{ key }]) => key);
    expect(second).not.toBe(first);
  });

  it('sends over plain http, where the browser has no randomUUID', async () => {
    vi.spyOn(crypto, 'randomUUID').mockImplementation(() => {
      throw new TypeError('crypto.randomUUID is not a function');
    });
    await made([]);
    expect(screen.getByRole('heading', { name: 'The course is saved as a draft' })).toBeTruthy();
    vi.mocked(crypto.randomUUID).mockRestore();
  });

  it('never stays busy when the sending itself breaks', async () => {
    vi.mocked(sendCourseFile).mockRejectedValue(new Error('the browser says no'));
    const { container } = renderInTheme(<CourseFileScreen />);
    await choose(container);
    expect(screen.getByRole('heading', { name: 'course.zip was not added' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Choose a file' })).toBeTruthy();
  });

  it('stops the sending when it is canceled', async () => {
    const hold = sending();
    const { container } = renderInTheme(<CourseFileScreen />);
    await choose(container);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel upload' }));
    expect(hold.signal?.aborted).toBe(true);
    expect(screen.getByRole('status').textContent).toBe('Upload canceled.');
  });
});
