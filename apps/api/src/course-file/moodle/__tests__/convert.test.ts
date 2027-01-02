import { MAX_COURSE_ITEMS, MAX_MODULE_ITEMS, MAX_MOODLE_LEFT_OUT } from '@open-lms/contracts';
import { buffer } from 'node:stream/consumers';
import sharp from 'sharp';
import { describe, expect, it, vi } from 'vitest';
import { docm, pdf } from '../../../lesson-files/__tests__/file-bytes.js';
import { mp4 } from '../../../videos/probe/__tests__/media-bytes.js';
import { checkFile } from '../../check-file.js';
import { Files } from '../../files.js';
import { type CourseFile } from '../../format.js';
import { Archive } from '../archive.js';
import { convertMoodle } from '../convert.js';
import { MAX_ACTIVITIES, MAX_SECTIONS, outlineOf } from '../outline.js';
import { XmlReader } from '../xml.js';
import {
  type Backup,
  type BackupActivity,
  entriesOf,
  oldMbz,
  tarOf,
  withFile,
} from './backup-builder.js';

const MIB = 1024 ** 2;
const HERE = { maxVideoBytes: MIB, maxLessonFileBytes: MIB };
const PNG = Buffer.from('iVBORw0KGgo=', 'base64');
const png = (words: string) => Buffer.concat([PNG, Buffer.from(words)]);

/** What a backup becomes, once every check of a course file held too. */
async function read(backup: Backup, { bytes = tarOf(entriesOf(backup)), here = HERE } = {}) {
  return withFile(bytes, async (path) => {
    const { listing, leftOut } = await convertMoodle(path, here);
    await checkFile(new Files(listing), here);
    const files = new Map<string, Buffer>();
    for (const file of listing.files) {
      files.set(file.name, await buffer(listing.open(file)));
    }
    const course = JSON.parse(String(files.get('course.json'))) as CourseFile;
    return { course, files, leftOut };
  });
}
const lessonsOf = ({ course }: { course: CourseFile }) =>
  (course.modules ?? []).flatMap(({ lessons }) => lessons);

const page = (content: string, more: Partial<BackupActivity> = {}): BackupActivity => ({
  ...{ kind: 'page', name: 'Exits', values: { content, contentformat: '1' } },
  ...more,
});
const file = (name: string, bytes: Buffer, more: object = {}): BackupActivity => ({
  ...{ kind: 'resource', name, files: [{ name, bytes, isMain: true }] },
  ...more,
});
const link = (externalurl: string): BackupActivity => ({
  ...{ kind: 'url', name: 'A site', values: { externalurl } },
});
const inOne = (...activities: BackupActivity[]): Backup => ({
  sections: [{ name: 'Start', activities }],
});

describe('the backup of a Moodle course', () => {
  it('becomes modules and lessons in the order of the course', async () => {
    const made = await read({
      title: 'Fire & smoke',
      summary: '<p>Every May.</p><p>For all.</p>',
      sections: [
        { activities: [{ kind: 'label', name: 'Welcome', values: { intro: '<p>Hello</p>' } }] },
        {
          ...{ name: 'Exits', summary: '<p>Where they are</p>', isHidden: true },
          activities: [
            page('<p>Stairs</p>', { values: { content: 'Stairs', intro: '<b>Read</b> it' } }),
            { ...link('https://example.test/map'), isHidden: true },
            file('Plan.pdf', pdf()),
            file('Tour.mp4', mp4()),
          ],
        },
        {},
      ],
    });
    expect(made.course).toMatchObject({
      ...{ title: 'Fire & smoke', description: 'Every May.\n\nFor all.', inOrder: false },
      modules: [
        {
          title: 'General',
          lessons: [{ title: 'Welcome', content: { kind: 'page', page: 'pages/1.json' } }],
        },
        {
          ...{ title: 'Exits', hidden: true },
          lessons: [
            { title: 'Exits', description: null, content: { kind: 'page' } },
            { title: 'Exits', description: 'Read it', content: { kind: 'page' } },
            {
              hidden: true,
              content: {
                kind: 'link',
                url: 'https://example.test/map',
                completionRule: 'on_confirm',
              },
            },
            { title: 'Plan.pdf', content: { kind: 'file', file: 'files/1.pdf', name: 'Plan.pdf' } },
            { content: { kind: 'video-file', file: 'videos/2.mp4', name: 'Tour.mp4' } },
          ],
        },
      ],
    });
    // Only what was hidden by itself stays hidden once the section is shown.
    expect(lessonsOf(made).filter(({ hidden }) => hidden)).toHaveLength(1);
    expect(made.files.get('files/1.pdf')).toEqual(pdf());
    expect(made.leftOut).toEqual({ count: 0, first: [] });
  });

  it('can be a zip, as an older Moodle makes it', async () => {
    const backup = inOne(page('<p>Stairs</p>'), file('Plan.pdf', pdf()), file('Tour.mp4', mp4()));
    const made = await read(backup, { bytes: oldMbz(backup) });
    expect(lessonsOf(made).map(({ content }) => content.kind)).toEqual([
      ...['page', 'file', 'video-file'],
    ]);
    expect(made.files.get('files/1.pdf')).toEqual(pdf());
  });

  it('names what is left out, where it was, and why', async () => {
    const made = await read(
      inOne(
        { kind: 'quiz', name: 'Ready?' },
        { kind: 'subsection', name: 'More' },
        link('mailto:someone@example.test'),
        page('<p></p>'),
        file('Plan.docm', docm()),
        file('Large.pdf', Buffer.concat([pdf(), Buffer.alloc(MIB), pdf()])),
        file('Gone.pdf', pdf('Gone'), {
          files: [{ name: 'Gone.pdf', bytes: pdf('Gone'), isMissing: true }],
        }),
        page('<p>Hear <audio src="@@PLUGINFILE@@/a.mp3"></audio></p>'),
        page('<p>Day two</p>', { availability: '{"op":"&","c":[{"type":"date","t":1}]}' }),
        page('<p>Day one</p>', { availability: '{"op":"&","c":[],"showc":[]}' }),
      ),
    );
    expect(lessonsOf(made)).toHaveLength(3);
    expect(made.leftOut.count).toBe(made.leftOut.first.length);
    expect(made.leftOut.first[0]).toEqual({
      ...{ section: 'Start', title: 'Ready?', kind: 'quiz', why: 'activity' },
    });
    expect(made.leftOut.first.map(({ why }) => why)).toEqual([
      ...['activity', 'address', 'empty', 'file_type', 'too_large', 'missing'],
      ...['parts', 'restriction'],
    ]);
  });

  it('takes pictures of its pages, each once, and makes a large one smaller', async () => {
    const noise = { type: 'gaussian', mean: 128, sigma: 60 } as const;
    const create = { width: 900, height: 900, channels: 3, background: 'red', noise } as const;
    const large = await sharp({ create }).png().toBuffer();
    expect(large.length).toBeGreaterThan(600 * 1024);
    const both =
      '<img src="@@PLUGINFILE@@/way%20out.png?a=1"><img src="@@PLUGINFILE@@/large.png">' +
      '<img src="@@PLUGINFILE@@/fake.png"><img src="@@PLUGINFILE@@/../x.png">';
    const files = [
      { name: 'way out.png', bytes: png('out') },
      { name: 'large.png', bytes: large },
      { name: 'fake.png', bytes: Buffer.from('<svg onload="steal()">') },
    ];
    const picture = { name: 'same.png', bytes: png('out') };
    const made = await read({
      sections: [
        {
          ...{ name: 'Start', summary: '<img src="@@PLUGINFILE@@/same.png">', pictures: [picture] },
          activities: [page(both, { files })],
        },
      ],
    });
    const names = [...made.files.keys()].filter((name) => name.startsWith('pictures/'));
    expect(names).toEqual(['pictures/1.png', 'pictures/2.webp']);
    expect(made.files.get('pictures/1.png')).toEqual(png('out'));
    expect(made.files.get('pictures/2.webp')?.length).toBeLessThanOrEqual(600 * 1024);
    expect(made.leftOut.first).toEqual([
      { section: 'Start', title: 'Exits', kind: 'page', why: 'parts' },
    ]);
  });

  it('keeps an upload once that many lessons are, and no file of a page that is none', async () => {
    const picture = { name: 'a.png', bytes: png('a') };
    const tooLong = `<img src="@@PLUGINFILE@@/a.png">${'<hr>'.repeat(20_001)}`;
    const many = `<img src="@@PLUGINFILE@@/a.png">${'x'.repeat(200_001)}`;
    const made = await read(
      inOne(
        ...[file('One.pdf', pdf()), file('Two.pdf', pdf())],
        ...[page(tooLong, { files: [picture] }), page(many, { files: [picture] })],
      ),
    );
    expect([...made.files.keys()]).toEqual(['course.json', 'files/1.pdf']);
    expect(lessonsOf(made)).toHaveLength(2);
    expect(made.leftOut.first.map(({ why }) => why)).toEqual(['too_long', 'too_long']);
  });

  it('leaves out only the activity that is longer than one file may be', async () => {
    const large = page(`<img src="data:image/png;base64,${'A'.repeat(4 * MIB)}">`, { name: 'Map' });
    const made = await read(inOne(page('<p>One</p>'), large, page('<p>Two</p>')));
    expect(lessonsOf(made).map(({ title }) => title)).toEqual(['Exits', 'Exits']);
    expect(made.leftOut).toEqual({
      count: 1,
      first: [{ section: 'Start', title: 'Map', kind: 'page', why: 'too_long' }],
    });
  });

  /** Nine links. The settings of each are a file of this many bytes. */
  const withSettingsOf = (bytes: number): Backup => {
    const end = '--></module>';
    const data = `${'<module><!--'.padEnd(bytes - end.length, 'x')}${end}`;
    const links = Array.from({ length: 9 }, () => link('https://example.test/map'));
    const more = links.map((_one, at) => ({ name: `activities/url_${at + 1}/module.xml`, data }));
    return { ...inOne(...links), more };
  };

  it('counts only what it reads towards the limit on all files together', async () => {
    const { leftOut } = await read(withSettingsOf(4 * MIB + 1));
    expect(leftOut.first.map(({ why }) => why)).toEqual(Array(9).fill('too_long'));
    await expect(read(withSettingsOf(4 * MIB))).rejects.toMatchObject({
      ...{ code: 'package_refused', message: expect.stringContaining('more than one course') },
    });
  });

  it('leaves out what a course has no room for, and names only the first', async () => {
    const activities = Array.from({ length: MAX_MODULE_ITEMS + 1 }, () => page('<p>One</p>'));
    const full = { name: 'Full', activities };
    const made = await read({ sections: [full, full, { name: 'Last', activities }] });
    expect(lessonsOf(made)).toHaveLength(MAX_COURSE_ITEMS);
    expect(made.course.modules).toHaveLength(2);
    expect(made.leftOut.count).toBe(2 + MAX_MODULE_ITEMS + 1);
    const quizzes = Array.from({ length: MAX_MOODLE_LEFT_OUT + 1 }, () => ({
      ...{ kind: 'quiz', name: 'Ready?' },
    }));
    const { leftOut } = await read(inOne(...quizzes));
    expect(leftOut.count).toBe(MAX_MOODLE_LEFT_OUT + 1);
    expect(leftOut.first).toHaveLength(MAX_MOODLE_LEFT_OUT);
  });

  it('can be a course with nothing in it, and a title nobody can see', async () => {
    const { course } = await read({ title: '\u200b', sections: [{}] });
    expect(course).toMatchObject({ title: 'Course', modules: null, content: null });
  });

  const section = (id: number) =>
    `<section><sectionid>${id}</sectionid><directory>sections/section_1</directory></section>`;
  const activity = (id: number) =>
    `<activity><moduleid>${id}</moduleid><sectionid>1</sectionid><directory>activities/quiz_1</directory></activity>`;
  const many = (count: number, one: (id: number) => string) =>
    Array.from({ length: count }, (_one, id) => one(id)).join('');
  it.each([
    ['as many as it may have', many(MAX_SECTIONS, section), many(MAX_ACTIVITIES, activity), true],
    ['too many sections', many(MAX_SECTIONS + 1, section), '', false],
    ['too many activities', section(1), many(MAX_ACTIVITIES + 1, activity), false],
    ['a section twice', section(1) + section(1), '', false],
    ['an activity twice', section(1), activity(1) + activity(1), false],
  ])(
    'has limits on its sections and activities: %s',
    async (_what, sections, activities, isFine) => {
      const list = `<a><information><contents><activities>${activities}</activities><sections>${sections}</sections></contents></information></a>`;
      const bytes = tarOf([
        { name: 'moodle_backup.xml', data: list },
        { name: 'sections/section_1/section.xml', data: '<section></section>' },
      ]);
      await withFile(bytes, async (path) => {
        const archive = await Archive.open(path);
        const xml = new XmlReader(archive);
        const reading = vi.spyOn(xml, 'read');
        const asked = outlineOf(archive, xml);
        if (isFine) {
          expect((await asked).sections).toHaveLength(MAX_SECTIONS);
        } else {
          await expect(asked).rejects.toMatchObject({ code: 'package_refused' });
        }
        // The list, and each section once. Nothing more is read of a backup that is refused.
        expect(reading).toHaveBeenCalledTimes(isFine ? 1 + MAX_SECTIONS : 1);
      });
    },
  );

  const DOCTYPE = '<!DOCTYPE x [<!ENTITY y SYSTEM "file:///etc/passwd">]>';
  it.each([
    ['is none', { name: 'moodle_backup.xml', data: 'not xml' }, 'moodle_backup.xml'],
    [
      'names an entity of its own',
      {
        name: 'activities/page_1/page.xml',
        data: `${DOCTYPE}<activity><page>&y;</page></activity>`,
      },
      'activities/page_1/page.xml',
    ],
    ['is not text', { name: 'files.xml', data: Buffer.from([0xff, 0xfe, 0]) }, 'files.xml'],
    ['is too long', { name: 'files.xml', data: ' '.repeat(4 * MIB + 1) }, 'files.xml'],
    [
      'names a folder Moodle does not make',
      {
        name: 'moodle_backup.xml',
        data: '<a><information><contents><sections><section><directory>../../etc</directory></section></sections></contents></information></a>',
      },
      'moodle_backup.xml',
    ],
  ])('is refused when what it says %s', async (_what, entry, path) => {
    const backup = { ...inOne(page('<p>One</p>')), more: [entry] };
    await expect(read(backup)).rejects.toMatchObject({
      ...{ code: 'package_refused', details: [expect.objectContaining({ path })] },
    });
  });

  it('is refused when it is the file of something else', async () => {
    const bytes = tarOf([{ name: 'course.json', data: '{}' }]);
    await expect(read({}, { bytes })).rejects.toMatchObject({ code: 'package_refused' });
  });
});
