import { MOODLE_LEFT_OUT_REASONS, type MoodleLeftOut } from '@open-lms/contracts';
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aCourse, COURSE_ID } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { putFile, type PutEnd } from '../../_upload/put-file';
import { MoodleImport } from '../MoodleImport';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/',
}));
vi.mock('../../_upload/put-file', () => ({ putFile: vi.fn() }));

const COURSE = aCourse({ published: false, content: null, moduleCounts: { modules: 2, items: 3 } });
const GZIP = new Uint8Array([0x1f, 0x8b, 8, 0]);
// Files can be read this way in every browser, and not in jsdom.
Blob.prototype.arrayBuffer ??= function (this: Blob) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.readAsArrayBuffer(this);
  });
};

async function choose(bytes: Uint8Array<ArrayBuffer> = GZIP, name = 'fire.mbz'): Promise<void> {
  const { container } = renderInTheme(<MoodleImport />);
  const picker = container.querySelector('input[type="file"]') as HTMLInputElement;
  await act(async () => {
    fireEvent.change(picker, { target: { files: [new File([bytes], name)] } });
  });
  // The file is read first, and that takes a moment.
  await screen.findByRole('heading', { name: /is saved as a draft|was not added/ });
}
const answers = (end: Partial<Extract<PutEnd, { kind: 'answered' }>>) =>
  vi.mocked(putFile).mockResolvedValue({
    ...{ kind: 'answered', good: true, status: 200, json: null },
    ...end,
  } as PutEnd);
const made = (first: MoodleLeftOut[], count = first.length, course = COURSE) =>
  answers({ json: { course, leftOut: { count, first } } });
const refuses = (code: string, paths: string[] = []) =>
  answers({ good: false, status: 422, json: { error: { code, paths } } });
const quiz: MoodleLeftOut = { section: 'Start', title: 'Ready?', kind: 'quiz', why: 'activity' };

beforeEach(() => void vi.resetAllMocks());
afterEach(cleanup);

describe('making a course from Moodle', () => {
  it('asks for a Moodle backup where a file is dropped', () => {
    renderInTheme(<MoodleImport />);
    expect(screen.getByText('Drag a Moodle backup here')).toBeTruthy();
    expect(screen.queryByText('Drag a zip here')).toBeNull();
  });

  it('sends the backup, and shows the way to the draft', async () => {
    made([]);
    await choose();
    expect(vi.mocked(putFile).mock.calls[0]?.[0]).toMatchObject({
      url: expect.stringMatching(/^\/admin-api\/courses\/from-moodle\?key=[\da-f-]{36}$/),
      type: 'application/vnd.moodle.backup',
    });
    expect(screen.getByRole('heading', { name: 'The course is saved as a draft' })).toBeTruthy();
    expect(screen.getByText('2 modules, 3 lessons')).toBeTruthy();
    const link = screen.getByRole('link', { name: 'Go to the course' });
    expect(link.getAttribute('href')).toBe(`/admin/courses/${COURSE_ID}`);
    expect(screen.queryByText(/not in the course/)).toBeNull();
    expect(screen.getByText('Look it over, then publish it.')).toBeTruthy();
    expect(screen.queryByText(/no lessons/)).toBeNull();
  });

  it.each([
    ['no modules at all', undefined],
    ['modules without a lesson', { modules: 1, items: 0 }],
  ])('says that the draft has no lessons, and offers to add some: %s', async (_how, counts) => {
    made([quiz], 1, aCourse({ published: false, content: null, moduleCounts: counts }));
    await choose();
    expect(screen.getByRole('heading', { name: 'The course is saved as a draft' })).toBeTruthy();
    expect(screen.getByText(/^It has no lessons yet: nothing in the backup/)).toBeTruthy();
    expect(screen.queryByText(/then publish it/)).toBeNull();
    expect(screen.getByText('Ready? (quiz), in Start')).toBeTruthy();
    const link = screen.getByRole('link', { name: 'Add content' });
    expect(link.getAttribute('href')).toBe(`/admin/courses/${COURSE_ID}/content`);
    expect(screen.queryByRole('link', { name: 'Go to the course' })).toBeNull();
  });

  it('names what was left out, by why, and how many more there are', async () => {
    const scorm = { section: 'Test', title: 'Ladders', kind: 'scorm', why: 'activity' } as const;
    const about = { section: null, title: 'Fire safety', kind: 'course', why: 'parts' } as const;
    made([quiz, about, scorm], 5);
    await choose();
    expect(screen.getByText(/nothing like them/)).toBeTruthy();
    expect(screen.getByText('Ready? (quiz), in Start')).toBeTruthy();
    expect(screen.getByText('Ladders (SCORM package), in Test')).toBeTruthy();
    expect(screen.getByText(/without some pictures/)).toBeTruthy();
    expect(screen.getByText('Fire safety')).toBeTruthy();
    expect(screen.getByText('And 2 more.')).toBeTruthy();
    expect(screen.queryByText(/larger than this LMS takes/)).toBeNull();
  });

  it('has words for every reason', async () => {
    made(MOODLE_LEFT_OUT_REASONS.map((why) => ({ ...quiz, title: `One ${why}`, why })));
    await choose();
    for (const why of MOODLE_LEFT_OUT_REASONS) {
      expect(screen.getByText(new RegExp(`^One ${why}\\b`))).toBeTruthy();
    }
  });

  it.each([
    ['something else', new TextEncoder().encode('%PDF'), /not the backup of a Moodle course/],
    ['nothing', new Uint8Array(), /It is empty/],
  ])('sends no file with %s in it', async (_what, bytes, words) => {
    await choose(bytes);
    expect(putFile).not.toHaveBeenCalled();
    expect(screen.getByText(words)).toBeTruthy();
  });

  it.each([
    ['package_refused', ['moodle_backup.xml'], /not the backup of a Moodle course/],
    ['package_refused', ['files.xml'], /without enrolled users/],
    ['package_refused', ['activities/page_1/page.xml'], /is in activities\/page_1\/page\.xml\./],
    ['payload_too_large', [], /over 512 MB once unpacked/],
    ['too_many_requests', [], /Other files are being uploaded/],
  ])('says why the LMS made no course: %s %s', async (code, paths, words) => {
    refuses(code, paths);
    await choose();
    // Beside the title: the field below has a hint of its own about the same backup.
    const title = screen.getByRole('heading', { name: 'fire.mbz was not added' });
    expect(within(title.parentElement!).getByText(words)).toBeTruthy();
  });
});
