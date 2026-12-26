import { type CourseContents, readCourseContents } from '@open-lms/db';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { type Actor } from '../../__tests__/world.js';
import { courseXml } from '../../cmi5/__tests__/cmi5-world.js';
import { manifest12, onDisk } from '../../scorm/package/__tests__/packages.js';
import { buildZip } from '../../scorm/package/__tests__/zip-builder.js';
import { listZip } from '../../scorm/package/zip.js';
import { checkPackages } from '../check-packages.js';
import { Files } from '../files.js';
import { type CourseFile, HEADER } from '../format.js';
import { COURSE_FILE_LIMITS, MAX_MANIFEST_BYTES } from '../limits.js';
import { checkSize } from '../size.js';
import { type CourseWorld, openCourseWorld } from './course-world.js';

const LESSONS = 40;
const SHARE = MAX_MANIFEST_BYTES / LESSONS;
const TOO_LARGE = 'The manifests of its packages are too large together';

type Content = NonNullable<CourseFile['modules']>[number]['lessons'][number]['content'];
const about = { title: 'All', description: null, objectives: [], category: null, cover: null };
/** A course whose lessons all play from one package. */
const courseOf = (content: Content): CourseFile => ({
  ...{ ...HEADER, ...about, inOrder: false, content: null },
  modules: [
    {
      title: 'All',
      lessons: Array.from({ length: LESSONS }, () => ({
        title: 'One',
        description: null,
        content,
      })),
    },
  ],
});
/** The same text, made longer where nobody reads it. */
const padded = (xml: string, bytes: number) =>
  `${xml}<!--${'x'.repeat(bytes - Buffer.byteLength(xml) - 7)}-->`;

async function filesOf(name: string, manifest: string) {
  const entries = [
    { name: `packages/1/${name}`, data: manifest, method: 0 },
    { name: 'packages/1/index.html', data: 'x' },
  ];
  const listing = await listZip(await onDisk(buildZip(entries)), COURSE_FILE_LIMITS);
  return { open: vi.spyOn(listing, 'open'), files: new Files(listing) };
}

describe('the manifests of all packages, on the way in', () => {
  const cmi5: Content = { kind: 'cmi5', package: 'packages/1' };

  it('may come to the limit, where every lesson of a cmi5 package counts', async () => {
    const { files } = await filesOf('cmi5.xml', padded(courseXml(), SHARE));
    const [one] = await checkPackages(files, courseOf(cmi5));
    expect(one.played).toHaveLength(LESSONS);
  });

  it('are refused above it before any of them is read', async () => {
    const { files, open } = await filesOf('cmi5.xml', padded(courseXml(), SHARE + 1));
    await expect(checkPackages(files, courseOf(cmi5))).rejects.toThrow(TOO_LARGE);
    expect(open).not.toHaveBeenCalled();
  });

  it('count once for a SCORM package, and so does what its lessons keep of them', async () => {
    const scorm: Content = { kind: 'scorm', package: 'packages/1', launch: 'index.html' };
    const { files } = await filesOf('imsmanifest.xml', padded(manifest12(), SHARE + 1));
    await expect(checkPackages(files, courseOf(scorm))).resolves.toHaveLength(1);
    const data = `<adlcp:datafromlms>${'x'.repeat(SHARE)}</adlcp:datafromlms>`;
    const large = manifest12().replace('</adlcp:masteryscore>', `$&${data}`);
    const all = await filesOf('imsmanifest.xml', large);
    await expect(checkPackages(all.files, courseOf(scorm))).rejects.toThrow(TOO_LARGE);
  });
});

describe('the manifests of all packages, on the way out', () => {
  let w: CourseWorld;
  let author: Actor;
  let whole: CourseContents;

  beforeAll(async () => {
    w = await openCourseWorld();
    author = await w.actor(['author']);
    const actor = { organisationId: w.org, id: author.id, requestId: null };
    const id = await w.wholeCourse(author);
    whole = (await readCourseContents(w.db, actor, id, () => undefined)) as CourseContents;
  });
  afterAll(() => w.close());

  function sharing(manifestBytes: number): CourseContents {
    const upload = whole.uploads.find(({ kind }) => kind === 'cmi5');
    const played = whole.played.find(
      ({ storagePrefix }) => storagePrefix === upload?.storagePrefix,
    );
    if (!upload || !played) {
      throw new Error('no cmi5 package');
    }
    const files = [{ path: 'cmi5.xml', size: manifestBytes }];
    const items = whole.items.filter(({ id }) => id === played.itemId);
    const all = Array.from({ length: LESSONS }, () => played);
    return { ...whole, items, played: all, uploads: [{ ...upload, files }] };
  }

  it('are counted as on the way in, so what is sent also comes back', () => {
    expect(() => checkSize(sharing(SHARE))).not.toThrow();
    expect(() => checkSize(sharing(SHARE + 1))).toThrow(/manifests of its packages/);
  });

  it('count with what each lesson of a SCORM package keeps', () => {
    const [one] = whole.played.filter(({ settings }) => settings !== null);
    const all = (size: number) => ({
      ...whole,
      played: [
        ...whole.played,
        ...Array(LESSONS).fill({ ...one, settings: { launchData: 'x'.repeat(size) } }),
      ],
    });
    expect(() => checkSize(all(SHARE - 100))).not.toThrow();
    expect(() => checkSize(all(SHARE))).toThrow(/manifests of its packages/);
  });
});
