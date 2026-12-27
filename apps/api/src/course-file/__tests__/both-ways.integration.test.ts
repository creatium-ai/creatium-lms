import { seedCourse, seedModule } from '@open-lms/db/testing';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { type Actor } from '../../__tests__/world.js';
import { cmi5Zip, courseXml } from '../../cmi5/__tests__/cmi5-world.js';
import {
  manifest12,
  manifest2004,
  SECOND_SCO,
  validEntries,
} from '../../scorm/package/__tests__/packages.js';
import { buildZip } from '../../scorm/package/__tests__/zip-builder.js';
import { keptBytes, Room } from '../kept.js';
import { type CourseWorld, EMPTY, openCourseWorld } from './course-world.js';

const scorm = (xml: string): Buffer =>
  buildZip([
    { name: 'imsmanifest.xml', data: xml },
    ...validEntries().slice(1),
    { name: 'two.html', data: 'two' },
  ]);
const TEXTS =
  '<title><langstring>\u5757</langstring></title><description><langstring>"b"</langstring></description>';
const nested = courseXml().replace(
  /<au[^]*<\/au>/,
  `<block id="https://a.test/1">${TEXTS}<block id="https://a.test/2">${TEXTS}$&</block></block>`,
);
const withParameters = manifest12().replace(
  'identifierref="res1"',
  `$& parameters="?a=${'x'.repeat(5000)}"`,
);

const SHAPES = [
  ['a SCORM 1.2 package', 'scorm', scorm(manifest12()), 1],
  ['two lessons of one package', 'scorm', scorm(manifest12('index.html', SECOND_SCO)), 2],
  [
    'texts that JSON writes in another way',
    'scorm',
    scorm(
      manifest12('index.html?a=%C3%BC&amp;b=1').replace('basics', '&quot;\u706b\\ \u{1f525}&quot;'),
    ),
    1,
  ],
  ['a long address', 'scorm', scorm(withParameters), 1],
  ['a SCORM 2004 package with settings', 'scorm', scorm(manifest2004()), 1],
  ['a manifest with a warning', 'scorm', scorm(manifest12().replace('>80<', '>much<')), 1],
  ['a cmi5 package', 'cmi5', cmi5Zip(), 1],
  ['a cmi5 course with blocks in blocks', 'cmi5', cmi5Zip(nested), 1],
] as const;

let w: CourseWorld;
let author: Actor;

beforeAll(async () => {
  w = await openCourseWorld();
  author = await w.actor(['author']);
});
afterEach(() => vi.restoreAllMocks());
afterAll(() => w.close());

/** What is counted for each lesson while `work` runs. */
async function countedIn<T>(work: () => Promise<T>) {
  const take = vi.spyOn(Room.prototype, 'take');
  const value = await work();
  const counted = take.mock.calls.flatMap(([rows]) => rows.map(keptBytes));
  take.mockRestore();
  return { value, counted };
}

describe('what a lesson keeps is counted the same in the export and in the import', () => {
  it.each(SHAPES)('for %s', async (_what, kind, zip, lessons) => {
    const courseId = await seedCourse(w.db, w.org, EMPTY);
    const { id } = await seedModule(w.db, { organisationId: w.org, courseId }, 0, 'Practice');
    const path = `/courses/${courseId}/modules/${id}/${kind}-package`;
    expect((await author.upload(path, zip, 'application/zip', 'post')).status).toBe(201);

    const out = await countedIn(() => w.download(author, courseId));
    expect(out.counted).toHaveLength(lessons);
    const back = await countedIn(() => w.bringIn(author, out.value));
    expect(back.counted).toEqual(out.counted);
    // And what is stored in the end is what was counted.
    const again = await countedIn(() => w.download(author, back.value.course.id));
    expect(again.counted).toEqual(out.counted);
  });
});
