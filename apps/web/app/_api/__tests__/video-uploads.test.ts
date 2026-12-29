// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
import { aVideo, COURSE_ID } from '../../../test/courses';
import { anItem, itemId, moduleId, theModules } from '../../../test/modules';
import { callApi } from '../call';
import { CompletedUpload } from '../course-shape';
import { startVideoUpload } from '../video-uploads';

vi.mock('../call', () => ({ callApi: vi.fn() }));
beforeEach(() => vi.mocked(callApi).mockReset());

const BODY = { fileName: 'talk.mp4', byteSize: 23 };
const course = { courseId: COURSE_ID };

it.each([
  ['the course', course, ''],
  ['a module', { ...course, moduleId: moduleId(2) }, `/modules/${moduleId(2)}`],
  ['a lesson', { ...course, itemId: itemId(2) }, `/items/${itemId(2)}`],
])('starts an upload for %s', async (_name, target, place) => {
  await startVideoUpload(target, BODY);
  expect(vi.mocked(callApi).mock.calls[0]?.[0]).toMatchObject({
    method: 'POST',
    path: `/courses/${COURSE_ID}${place}/video-uploads`,
    body: BODY,
  });
});

it('asks the API nothing for a place that is no id', async () => {
  const targets = [
    { courseId: '../me' },
    { ...course, moduleId: '..' },
    { ...course, itemId: '..' },
  ];
  for (const target of targets) {
    expect(await startVideoUpload(target, BODY)).toMatchObject({ ok: false });
  }
  expect(callApi).not.toHaveBeenCalled();
});

it('reads what an upload became, beside a lesson of a type newer than this page', () => {
  const [module] = theModules().modules;
  const newer = { ...anItem(3, 'Newer'), content: { kind: 'hologram' } };
  const course = theModules({ modules: [{ ...module!, items: [newer as never] }] });
  const read = CompletedUpload.parse({ ...aVideo(), uploaded: { itemId: itemId(3), course } });
  expect(read.uploaded?.course.modules[0]?.items[0]?.content).toEqual({ kind: 'other' });
  expect(CompletedUpload.parse(aVideo()).uploaded).toBeUndefined();
});
