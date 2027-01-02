import { randomBytes } from 'node:crypto';
import { schema } from '@open-lms/db';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { type Actor } from '../../__tests__/world.js';
import { buildZip, type ZipEntrySpec } from '../../scorm/package/__tests__/zip-builder.js';
import { videoLimits } from '../../videos/settings.js';
import { NEWEST_VERSION } from '../version.js';
import { type CourseWorld, filesIn, openCourseWorld, png, VTT } from './course-world.js';

const { auditEvents, coursePictures, courses, cmi5Packages, lessonPages, lessonPictures } = schema;
const { packageLeftovers, scormPackages, videoCaptions, videos } = schema;
const TABLES = [
  ...[auditEvents, coursePictures, courses, cmi5Packages, lessonPages, lessonPictures],
  ...[packageLeftovers, scormPackages, videoCaptions, videos],
  schema.courseModules,
  schema.courseItems,
];

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Files = Map<string, Buffer>;
type Change = (files: Files) => void;

let w: CourseWorld;
let author: Actor;
let archive: Buffer;
let whole: Files;
let film: Files;

beforeAll(async () => {
  w = await openCourseWorld();
  author = await w.actor(['author']);
  archive = await w.download(author, await w.wholeCourse(author));
  whole = await filesIn(archive);
  film = await filesIn(await w.download(author, await w.videoCourse()));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
afterAll(() => w.close());

const specs = (files: Files): ZipEntrySpec[] => [...files].map(([name, data]) => ({ name, data }));
const changed = (files: Files, change: Change): ZipEntrySpec[] => {
  const copy = new Map(files);
  change(copy);
  return specs(copy);
};
/** Changes what is said in one of the JSON files. */
const said =
  (change: (value: Json) => void, name = 'course.json'): Change =>
  (files) => {
    const value = JSON.parse((files.get(name) as Buffer).toString());
    change(value);
    files.set(name, Buffer.from(JSON.stringify(value)));
  };
const put =
  (name: string, data: Buffer | string): Change =>
  (files) =>
    void files.set(name, Buffer.from(data));
const without =
  (name: string): Change =>
  (files) =>
    void files.delete(name);
const lesson = (module: number, at: number, change: (content: Json) => void): Change =>
  said(({ modules }) => change(modules[module].lessons[at].content));

const stored = async () => ({
  rows: await Promise.all(TABLES.map((table) => w.db.$count(table))),
  objects: [...w.media.keys()].sort(),
});

async function refusedWith(zip: Buffer) {
  const before = await stored();
  const { status, body } = await w.send(author, zip);
  expect(await stored()).toEqual(before);
  return { status, ...body.error } as { status: number; code: string; details?: Json[] };
}

it('refuses an interrupted course download and accepts the complete file on retry', async () => {
  // A download can end cleanly at the transport layer even if the ZIP end record is incomplete.
  for (const missing of [22, 1]) {
    expect(await refusedWith(archive.subarray(0, -missing))).toMatchObject({
      status: 422,
      code: 'package_refused',
      details: [{ path: 'file' }],
    });
  }
  expect((await w.send(author, archive)).status).toBe(201);
});

it('is taken when nothing is wrong with it, also when another program packed it', async () => {
  expect((await w.send(author, buildZip(specs(whole)))).status).toBe(201);
  expect((await w.send(author, buildZip(specs(film)))).status).toBe(201);
});

it('has no category and no description when they are empty', async () => {
  const zip = buildZip(
    changed(
      whole,
      said((c) => Object.assign(c, { category: ' ', description: '' })),
    ),
  );
  const { course } = await w.bringIn(author, zip);
  expect(course).toMatchObject({ category: null, description: null });
});

it.each(['coach', 'roleplay'])(
  'names the lesson that is a %s, which no module can have',
  async (kind) => {
    const change = lesson(0, 1, (content) => {
      delete content.completionRule;
      Object.assign(content, { kind, url: 'https://talk.example.test/', targetId: 'one' });
    });
    const refused = await refusedWith(buildZip(changed(whole, change)));
    expect(refused).toMatchObject({ status: 422, message: expect.stringContaining('"A site"') });
    expect(refused.details?.[0].path).toBe('course.json.modules.0.lessons.1.content.kind');
  },
);

describe('a video that an upload of it would not take', () => {
  it('is refused with its size, before anything is stored', async () => {
    const small = await openCourseWorld({ videoLimits: { ...videoLimits(), maxBytes: 1024 ** 2 } });
    const someone = await small.actor(['author']);
    const store = vi.spyOn(small.media, 'put');
    const large = Buffer.concat([film.get('videos/1.mp4') as Buffer, randomBytes(3 * 1024 ** 2)]);
    const { status, body } = await small.send(
      someone,
      buildZip(changed(film, put('videos/1.mp4', large))),
    );
    expect([status, body.error.message]).toEqual([
      422,
      'The video in this file has 4 MiB. This LMS takes videos of up to 1 MiB.',
    ]);
    expect(body.error.details[0].path).toBe('videos/1.mp4');
    expect(store).not.toHaveBeenCalled();
    expect((await small.send(someone, buildZip(specs(film)))).status).toBe(201);
    await small.close();
  });
});

const waitsFor = (lesson: number) => ({
  opens: { when: { match: 'all', conditions: [{ lesson }] } },
});

describe('the file of a course is refused, and nothing of it stays', () => {
  const COURSE = 'course.json';
  const [PAGE, PICTURE] = ['pages/1.json', 'pictures/2.png'];
  const MANIFEST = 'packages/1/imsmanifest.xml';

  it.each<[string, Change, string]>([
    ['has no course in it', without(COURSE), 'file'],
    ['has a course that is not JSON', put(COURSE, '{'), COURSE],
    ['is something else', said((c) => (c.format = 'other')), COURSE],
    ['is from a newer LMS', said((c) => (c.version = NEWEST_VERSION + 1)), `${COURSE}.version`],
    [
      'has a lesson that waits for itself',
      said((c) => Object.assign(c.modules[0].lessons[1], waitsFor(2))),
      COURSE,
    ],
    [
      'has a lesson that waits for one that is not there',
      said((c) => Object.assign(c.modules[0].lessons[1], waitsFor(99))),
      COURSE,
    ],
    ['says something unknown', said((c) => (c.price = 1)), COURSE],
    ['has no name', said((c) => (c.title = '')), `${COURSE}.title`],
    [
      'has a course with modules and content',
      said((c) => (c.content = { kind: 'tool' })),
      `${COURSE}.content`,
    ],
    [
      'opens a script',
      lesson(0, 1, (c) => (c.url = 'javascript:alert(1)')),
      `${COURSE}.modules.0.lessons.1.content.url`,
    ],
    [
      'records at a plain site',
      lesson(0, 1, (c) => (c.mayRecord = true)),
      `${COURSE}.modules.0.lessons.1.content.mayRecord`,
    ],
    [
      'names a file outside',
      lesson(0, 2, (c) => (c.page = '../pages/1.json')),
      `${COURSE}.modules.0.lessons.2.content.page`,
    ],
    ['misses a page', without(PAGE), PAGE],
    ['has a page that is not JSON', put(PAGE, 'words'), PAGE],
    ['has a page without its words', said((p) => delete p.content, PAGE), `${PAGE}.content`],
    ['has a page that is no list', said((p) => (p.content = 'words'), PAGE), `${PAGE}.content`],
    ['has a page with a script', said((p) => p.content.push({ type: 'script' }), PAGE), PAGE],
    [
      'has a page with a picture from elsewhere',
      said((p) => (p.content[1].attrs.pictureId = 'https://a.test/b.png'), PAGE),
      'https://a.test/b.png',
    ],
    ['misses a picture', without(PICTURE), PICTURE],
    ['has a picture that is a web page', put(PICTURE, '<html>'), PICTURE],
    ['has a picture that is too large', put(PICTURE, png('x'.repeat(700 * 1024)).bytes), PICTURE],
    [
      'misses a package',
      (files) =>
        [...files.keys()]
          .filter((name) => name.startsWith('packages/1/'))
          .forEach((name) => files.delete(name)),
      'packages/1',
    ],
    ['has a package with a broken manifest', put(MANIFEST, '<manifest'), MANIFEST],
    ['misses the file a package starts from', without('packages/1/index.html'), 'packages/1'],
    [
      'has a lesson its package does not have',
      lesson(1, 0, (c) => (c.launch = 'three.html')),
      'packages/1',
    ],
    [
      'has a lesson its package has under another name',
      lesson(1, 0, (c) => (c.identifier = 'item2')),
      'packages/1',
    ],
    [
      'has a package of two kinds',
      lesson(1, 1, (c) => {
        delete c.launch;
        c.kind = 'cmi5';
      }),
      COURSE,
    ],
    ['has a file nobody asks for', put('notes.txt', 'words'), 'notes.txt'],
    ['has a package nobody plays', put('packages/9/a.txt', 'words'), 'packages/9/a.txt'],
  ])('one that %s', async (_what, change, path) => {
    const refused = await refusedWith(buildZip(changed(whole, change)));
    expect(refused).toMatchObject({ status: 422, code: 'package_refused' });
    expect(refused.details?.[0].path).toMatch(new RegExp(`^${path.replaceAll('.', '\\.')}`));
  });

  it.each<[string, Change, string]>([
    ['that is not a video', put('videos/1.mp4', 'words'), 'videos/1.mp4'],
    [
      'with captions that are too large as the LMS writes them',
      put('videos/1.de.vtt', VTT.replace('Hello', '&'.repeat(500_000))),
      'videos/1.de.vtt',
    ],
    ['with captions that are none', put('videos/1.de.vtt', 'words'), 'videos/1.de.vtt'],
    [
      'with a path for a name',
      said(({ content }) => (content.name = '../film.mp4')),
      'course.json.content.name',
    ],
    ['without its captions', without('videos/1.de.vtt'), 'videos/1.de.vtt'],
    [
      'with captions twice',
      said(({ content }) => content.captions.push(content.captions[0])),
      'course.json.content.captions',
    ],
  ])('one with a video %s', async (_what, change, path) => {
    const refused = await refusedWith(buildZip(changed(film, change)));
    expect(refused).toMatchObject({ status: 422, code: 'package_refused', details: [{ path }] });
  });

  it.each<[string, ZipEntrySpec]>([
    ['a file that goes outside', { name: '../a.txt', data: 'x' }],
    [
      'a link in place of a file',
      { name: 'packages/1/a.txt', data: '/etc/passwd', unixMode: 0o120777 },
    ],
    ['the same file twice', { name: 'COURSE.json', data: '{}' }],
  ])('one with %s', async (_what, entry) => {
    const refused = await refusedWith(buildZip([...specs(whole), entry]));
    const details = [{ path: entry.name }];
    expect(refused).toMatchObject({ status: 422, code: 'package_refused', details });
  });

  it('one with a file that turns out damaged while the others are stored already', async () => {
    const damaged = specs(whole).map((entry) =>
      entry.name === 'packages/2/index.html'
        ? { ...entry, method: 0, packed: Buffer.from(entry.data as Buffer).fill('x') }
        : entry,
    );
    expect(await refusedWith(buildZip(damaged))).toMatchObject({
      status: 422,
      message: expect.stringMatching(/^The package of ".+" was refused: /),
      details: [{ path: 'packages/2/index.html' }],
    });
  });

  it('one with a damaged video', async () => {
    const damaged = specs(film).map((entry) =>
      entry.name === 'videos/1.mp4'
        ? { ...entry, method: 0, packed: Buffer.from(entry.data as Buffer).fill('x') }
        : entry,
    );
    const refused = await refusedWith(buildZip(damaged));
    expect(refused).toMatchObject({ status: 422, details: [{ path: 'videos/1.mp4' }] });
  });

  it('one with a broken package, and says of which lesson', async () => {
    const refused = await refusedWith(buildZip(changed(whole, put(MANIFEST, '<manifest'))));
    expect(refused).toMatchObject({
      message: expect.stringMatching(/^The package of "Fire safety basics" was refused: /),
    });
    const [line] = w
      .logLines()
      .filter(({ msg }) => msg === 'course file refused')
      .slice(-1);
    expect(line).toMatchObject({ code: 'manifest_invalid' });
  });

  it('one that plays a package of two lessons as a whole course, as an upload of it is', async () => {
    const files = [...whole].filter(([name]) => name.startsWith('packages/1/'));
    const about = JSON.parse((whole.get(COURSE) as Buffer).toString());
    const [{ content }] = about.modules[1].lessons;
    const course = { ...about, cover: null, modules: null, content };
    const zip = buildZip(specs(new Map([[COURSE, Buffer.from(JSON.stringify(course))], ...files])));
    expect(await refusedWith(zip)).toMatchObject({
      status: 422,
      message: expect.stringContaining('The package has 2 lessons'),
      details: [{ path: 'packages/1' }],
    });
  });

  it('one with a damaged picture, and says which', async () => {
    const damaged = specs(whole).map((entry) =>
      entry.name === PICTURE
        ? { ...entry, method: 0, packed: Buffer.from(entry.data as Buffer).fill('x') }
        : entry,
    );
    expect(await refusedWith(buildZip(damaged))).toMatchObject({ details: [{ path: PICTURE }] });
  });

  it('before anything is stored, when that can be told', async () => {
    const store = vi.spyOn(w.media, 'put');
    const change = lesson(1, 0, (content) => (content.launch = 'three.html'));
    await refusedWith(buildZip(changed(whole, change)));
    expect(store).not.toHaveBeenCalled();
  });

  it('something that is not a zip', async () => {
    const refused = await refusedWith(Buffer.from('words'));
    expect(refused).toMatchObject({ status: 422, details: [{ path: 'file' }] });
  });
});

describe('nothing of a good file stays either', () => {
  it('when the company has no room for it', async () => {
    vi.stubEnv('COMPANY_MAX_STORAGE_MB', '1');
    const files = new Map(whole);
    // The upload itself is small enough: only what is in it does not fit.
    for (const name of ['one.bin', 'two.bin']) {
      files.set(`packages/1/${name}`, Buffer.alloc(600 * 1024));
    }
    expect(await refusedWith(buildZip(specs(files)))).toMatchObject({
      code: 'company_storage_limit',
    });
  });

  it('when the database refuses the course after its files were stored', async () => {
    const store = vi.spyOn(w.media, 'put');
    const change = w.db.transaction.bind(w.db);
    let refused = 0;
    vi.spyOn(w.db, 'transaction').mockImplementation((...asked) => {
      if (store.mock.calls.length > 0 && refused === 0) {
        refused += 1;
        return Promise.reject(new Error('the database refuses'));
      }
      return change(...asked);
    });
    expect(await refusedWith(buildZip(specs(whole)))).toMatchObject({ status: 500 });
    expect(refused).toBe(1);
  });

  it('when storage stops halfway', async () => {
    const { put: store } = w.media;
    let count = 0;
    vi.spyOn(w.media, 'put').mockImplementation((...args) => {
      count += 1;
      return count > 4 ? Promise.reject(new Error('storage is down')) : store(...args);
    });
    expect((await refusedWith(buildZip(specs(whole)))).status).toBeGreaterThanOrEqual(500);
    expect(count).toBeGreaterThan(4);
  });
});

it('writes no word of the file to the log', async () => {
  await w.send(author, buildZip(changed(whole, put('Secret plan.txt', 'words'))));
  await w.send(author, buildZip(specs(whole)));
  const lines = JSON.stringify(w.logLines());
  expect(lines).toContain('course file refused');
  expect(lines).toContain('course made from a file');
  for (const word of ['Secret plan', 'Brände', 'learn.example.test']) {
    expect(lines).not.toContain(word);
  }
});
