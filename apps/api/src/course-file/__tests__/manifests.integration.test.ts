import { type CourseContents, readCourseContents, type ScormPackageRow } from '@open-lms/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Actor } from '../../__tests__/world.js';
import { CMI5_MANIFEST } from '../../cmi5/course-structure.js';
import { courseXml } from '../../cmi5/__tests__/cmi5-world.js';
import { manifest12 } from '../../scorm/package/__tests__/packages.js';
import { DEFAULT_LIMITS } from '../../scorm/package/limits.js';
import { SCORM_MANIFEST } from '../../scorm/package/manifest.js';
import { checkPackages } from '../check-packages.js';
import { keptBytes } from '../kept.js';
import { COURSE_FILE_LIMITS, MAX_KEPT_BYTES, MAX_MANIFEST_BYTES } from '../limits.js';
import { checkSize, exportLimits } from '../size.js';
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
    kept: (xml: string) => {
      const { title, course, warnings } = CMI5_MANIFEST.read(xml, DEFAULT_LIMITS);
      return { title, structure: course, warnings };
    },
  },
  {
    content: { kind: 'scorm', package: 'packages/1', launch: 'index.html' },
    name: 'imsmanifest.xml',
    xml: (words: string) =>
      manifest12().replace('</adlcp:masteryscore>', `$&${LAUNCH_DATA.replace('x', words)}`),
    kept: (xml: string) => {
      const { title, launchHref, settings, warnings } = SCORM_MANIFEST.read(xml, DEFAULT_LIMITS);
      return { title, launchHref, scormVersion: '1.2', settings, warnings };
    },
  },
] satisfies { content: Content; [more: string]: unknown }[];

describe.each(KINDS)('what lessons keep of a shared $content.kind manifest', (one) => {
  const course = courseOf(one.content);
  const keeping = (bytes: number) => {
    // As long as it is read with the same warnings.
    const some = 100_000;
    const besides = JSON.stringify(one.kept(one.xml('x'.repeat(some)))).length - some;
    return filesOf(one.name, one.xml('x'.repeat(bytes - besides)));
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

it('counts a block again in each block around it, as it is stored', async () => {
  const words =
    '<title><langstring>x</langstring></title><description><langstring>x</langstring></description>';
  const [start, au, end] = courseXml().split(/(<au[^]*<\/au>)/);
  const nested = Array.from({ length: 8 }).reduce<string>(
    (inner, _, at) => `<block id="https://a.test/${at}">${words}${inner}</block>`,
    au.replace('How to use one', 'x'.repeat(500_000)),
  );
  const { files } = await filesOf('cmi5.xml', `${start}${nested}${end}`);
  const course = courseOf({ kind: 'cmi5', package: 'packages/1' });
  course.modules?.[0].lessons.splice(5);
  await expect(checkPackages(files, course)).rejects.toThrow(TOO_LARGE);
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
    const limits = { take: () => undefined, check: () => undefined };
    whole = (await readCourseContents(w.db, actor, id, limits)) as CourseContents;
  });
  afterAll(() => w.close());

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
    const row = (bytes: number) => {
      const least = keptBytes({ title: '' });
      return {
        title: 'x'.repeat(bytes - least),
        fileCount: 1,
        storagePrefix: 'a/',
      } as ScormPackageRow;
    };
    const each = MAX_KEPT_BYTES / LESSONS;
    const { take } = exportLimits();
    Array.from({ length: LESSONS }).forEach(() => take(row(each)));
    expect(() => take(row(100))).toThrow(/manifests of its packages/);
  });

  it('may have as many files as an import takes, counted before they are read', () => {
    const { maxFiles } = COURSE_FILE_LIMITS;
    const row = (at: number, fileCount: number) =>
      ({ title: 'One', fileCount, storagePrefix: `${at}/` }) as ScormPackageRow;
    const { take } = exportLimits();
    [row(1, maxFiles / 2), row(1, maxFiles / 2), row(2, maxFiles / 2)].forEach(take);
    expect(() => take(row(3, 1))).toThrow(/too large for one file/);
  });
});
