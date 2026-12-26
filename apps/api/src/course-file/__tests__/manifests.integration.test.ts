import { type CourseContents, readCourseContents } from '@open-lms/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Actor } from '../../__tests__/world.js';
import { CMI5_MANIFEST } from '../../cmi5/course-structure.js';
import { courseXml } from '../../cmi5/__tests__/cmi5-world.js';
import { manifest12 } from '../../scorm/package/__tests__/packages.js';
import { DEFAULT_LIMITS } from '../../scorm/package/limits.js';
import { SCORM_MANIFEST } from '../../scorm/package/manifest.js';
import { checkPackages } from '../check-packages.js';
import { MAX_KEPT_BYTES, MAX_MANIFEST_BYTES } from '../limits.js';
import { jsonBytes } from '../manifests.js';
import { checkSize } from '../size.js';
import { type CourseWorld, openCourseWorld } from './course-world.js';
import { type Content, courseOf, filesOf, LESSONS } from './one-package.js';

const PACKAGES = 32;
const TOO_LARGE = 'The manifests of its packages are too large together';

/** The same text, made longer where nobody reads it. */
const padded = (xml: string, bytes: number) =>
  `${xml}<!--${'x'.repeat(bytes - Buffer.byteLength(xml) - 7)}-->`;

describe('the manifests of all packages, on the way in', () => {
  const each = MAX_MANIFEST_BYTES / PACKAGES;
  const course = courseOf(
    ...Array.from({ length: PACKAGES }, (_, at) => ({
      ...{ kind: 'cmi5' as const, package: `packages/${at + 1}` },
    })),
  );

  it('may come to the limit', async () => {
    const { files } = await filesOf('cmi5.xml', padded(courseXml(), each), { count: PACKAGES });
    await expect(checkPackages(files, course)).resolves.toHaveLength(PACKAGES);
  });

  it('are refused above it before any of them is read', async () => {
    const over = padded(courseXml(), each + 1);
    const { files, open } = await filesOf('cmi5.xml', over, { count: PACKAGES });
    await expect(checkPackages(files, course)).rejects.toThrow(TOO_LARGE);
    expect(open).not.toHaveBeenCalled();
  });
});

const LAUNCH_DATA = '<adlcp:datafromlms>x</adlcp:datafromlms>';
const KINDS = [
  {
    ...{ content: { kind: 'cmi5', package: 'packages/1' }, name: 'cmi5.xml' },
    xml: (words: string) => courseXml().replace('Up and down', words),
    kept: (xml: string): unknown => CMI5_MANIFEST.read(xml, DEFAULT_LIMITS).course,
  },
  {
    content: { kind: 'scorm', package: 'packages/1', launch: 'index.html' },
    name: 'imsmanifest.xml',
    xml: (words: string) =>
      manifest12().replace('</adlcp:masteryscore>', `$&${LAUNCH_DATA.replace('x', words)}`),
    kept: (xml: string): unknown => SCORM_MANIFEST.read(xml, DEFAULT_LIMITS).settings,
  },
] satisfies { content: Content; [more: string]: unknown }[];

describe.each(KINDS)('what lessons keep of a shared $content.kind manifest', (one) => {
  const course = courseOf(one.content);
  const keeping = (bytes: number) => {
    const least = JSON.stringify(one.kept(one.xml('x'))).length;
    return filesOf(one.name, one.xml('x'.repeat(bytes - least + 1)));
  };

  it('may come to the limit, where each lesson counts', async () => {
    const { files } = await keeping(MAX_KEPT_BYTES / LESSONS);
    const [{ played }] = await checkPackages(files, course);
    expect(played).toHaveLength(LESSONS);
  });

  it('is refused above it', async () => {
    const { files } = await keeping(MAX_KEPT_BYTES / LESSONS + 1);
    await expect(checkPackages(files, course)).rejects.toThrow(TOO_LARGE);
  });
});

it('counts what blocks inside of blocks make of a small manifest', async () => {
  const words =
    '<title><langstring>x</langstring></title><description><langstring>x</langstring></description>';
  const [start, au, end] = courseXml().split(/(<au[^]*<\/au>)/);
  const nested = Array.from({ length: 50 }).reduce<string>(
    (inner, _, at) => `<block id="https://a.test/${at}">${words}${inner}</block>`,
    au.replace('How to use one', 'x'.repeat(500_000)),
  );
  const { files } = await filesOf('cmi5.xml', `${start}${nested}${end}`);
  const course = courseOf({ kind: 'cmi5', package: 'packages/1' });
  course.modules?.[0].lessons.splice(1);
  await expect(checkPackages(files, course)).rejects.toThrow(TOO_LARGE);
});

it.each([
  [{ a: ['ü', 1, null, { b: true }], 'a"b': {}, c: [], d: 0.5, e: undefined }],
  ['\n'],
  [[]],
])('knows the bytes of the JSON of %j', (value) => {
  expect(jsonBytes(value)).toBe(Buffer.byteLength(JSON.stringify(value)));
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

  it('count what lessons keep as on the way in', () => {
    const kept = whole.played.map(({ settings, keptBytes }) => ({ settings, keptBytes }));
    const { course } = CMI5_MANIFEST.read(courseXml(), DEFAULT_LIMITS);
    const scorm = kept.flatMap(({ settings }) => settings ?? []);
    expect(kept.map(({ keptBytes }) => keptBytes)).toEqual(
      [...scorm, course].map((one) => jsonBytes(one)),
    );
  });

  it('may come to the limit, and are refused above it', () => {
    const [upload] = whole.uploads.filter(({ kind }) => kind === 'cmi5');
    const having = (size: number): CourseContents => ({
      ...whole,
      uploads: [...whole.uploads, { ...upload, files: [{ path: 'cmi5.xml', size }] }],
    });
    const others = whole.uploads.flatMap(({ files }) =>
      files.filter(({ path }) => path === 'cmi5.xml' || path === 'imsmanifest.xml'),
    );
    const rest = MAX_MANIFEST_BYTES - others.reduce((sum, { size }) => sum + size, 0);
    expect(() => checkSize(having(rest))).not.toThrow();
    expect(() => checkSize(having(rest + 1))).toThrow(/manifests of its packages/);
  });

  it('may have lessons that keep as much as an import takes, and no more', () => {
    const [one] = whole.played;
    const sharing = (keptBytes: number) => ({
      ...whole,
      played: [
        ...whole.played.map((all) => ({ ...all, keptBytes: 0 })),
        ...Array(LESSONS).fill({ ...one, keptBytes }),
      ],
    });
    expect(() => checkSize(sharing(MAX_KEPT_BYTES / LESSONS))).not.toThrow();
    expect(() => checkSize(sharing(MAX_KEPT_BYTES / LESSONS + 1))).toThrow(/manifests of its/);
  });
});
