import { beforeEach, expect, it, vi } from 'vitest';
import { aCoach, COURSE_ID } from '../../../../../../test/courses';
import { signedInAs } from '../../../../../../test/me';
import { loadCourse } from '../../../../../_api/courses';
import { loadMe } from '../../../../../_api/me';
import * as content from '../content/page';
import * as edit from '../edit/page';
import * as mayRead from '../may-read/page';
import * as uploadPackage from '../package/page';
import * as course from '../page';
import * as publish from '../publish/page';
import * as published from '../published/page';
import * as video from '../video/page';

vi.mock('../../../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../../../_api/brand', () => ({ loadBrand: async () => ({ name: null }) }));
vi.mock('../../../../../_api/courses', () => ({ loadCourse: vi.fn() }));

const props = { params: Promise.resolve({ id: COURSE_ID }) };

beforeEach(() => {
  vi.mocked(loadMe).mockResolvedValue(signedInAs('admin'));
  vi.mocked(loadCourse).mockReset().mockResolvedValue({ ok: true, data: aCoach() });
});

it.each([
  ['course', course],
  ['content', content],
  ['edit', edit],
  ['may read', mayRead],
  ['package', uploadPackage],
  ['publish', publish],
  ['published', published],
  ['video', video],
])('names the course in the browser tab on its %s page', async (_name, page) => {
  expect(await page.generateMetadata(props)).toEqual({ title: 'Giving feedback · Your LMS admin' });
  expect(loadCourse).toHaveBeenCalledWith(COURSE_ID);
});

it('keeps the menu title when the course is missing', async () => {
  vi.mocked(loadCourse).mockResolvedValue({ ok: false, kind: 'not_found' });
  expect(await course.generateMetadata(props)).toEqual({ title: 'Courses · Your LMS admin' });
});

it('does not look up a course for a person who may not open the page', async () => {
  vi.mocked(loadMe).mockResolvedValue(signedInAs('manager'));
  expect((await course.generateMetadata(props)).title).toBe('No access · Your LMS admin');
  vi.mocked(loadMe).mockResolvedValue(signedInAs('author'));
  expect((await mayRead.generateMetadata(props)).title).toBe('No access · Your LMS admin');
  expect(loadCourse).not.toHaveBeenCalled();
});
