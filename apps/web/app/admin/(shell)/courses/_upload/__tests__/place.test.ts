// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { openUploads, startUpload } from '../api';
import { isSamePlace, isWhole, type VideoPlace } from '../place';

const COURSE = { courseId: 'course-1' };
const MODULE = { ...COURSE, moduleId: 'module-1' };
const ITEM = { ...COURSE, itemId: 'item-1' };

afterEach(() => vi.unstubAllGlobals());

it('tells the video of a course from one for a module or a lesson of it', () => {
  expect([COURSE, MODULE, ITEM].map((place: VideoPlace) => isWhole(place))).toEqual([
    true,
    false,
    false,
  ]);
});

it('tells one place from another', () => {
  expect(isSamePlace(MODULE, { ...MODULE })).toBe(true);
  expect(isSamePlace(COURSE, { ...COURSE })).toBe(true);
  for (const other of [COURSE, ITEM, { ...MODULE, moduleId: 'module-2' }]) {
    expect(isSamePlace(MODULE, other)).toBe(false);
  }
});

it.each([
  ['a course', COURSE, 'course-1/video-uploads'],
  ['a module', MODULE, 'course-1/modules/module-1/video-uploads'],
  ['a lesson', ITEM, 'course-1/items/item-1/video-uploads'],
])('starts an upload at %s', async (_name, place, path) => {
  const fetched = vi.fn<typeof fetch>(async () => Response.json({}));
  vi.stubGlobal('fetch', fetched);
  await startUpload(place, { fileName: 'talk.mp4', byteSize: 23 });
  expect(fetched.mock.calls[0]?.[0]).toBe(`/admin-api/courses/${path}`);
  await openUploads('course-1');
  expect(fetched.mock.calls[1]?.[0]).toBe('/admin-api/courses/course-1/video-uploads');
});
