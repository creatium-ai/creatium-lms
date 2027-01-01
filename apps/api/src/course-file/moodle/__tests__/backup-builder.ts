import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { buildZip } from '../../../scorm/package/__tests__/zip-builder.js';

const BLOCK = 512;

/** One entry of a hand-built tar. What a hostile one could lie about can be set. */
export interface TarEntry {
  name: string;
  data?: Buffer | string;
  kind?: string;
  prefix?: string;
  size?: number;
  /** Changes a byte after the checksum was made. */
  damaged?: boolean;
}

const octal = (value: number, length: number) => `${value.toString(8).padStart(length - 1, '0')}\0`;

function headerOf({ name, kind = '0', prefix = '', damaged }: TarEntry, size: number): Buffer {
  const header = Buffer.alloc(BLOCK);
  header.write(name, 0, 100);
  header.write(octal(0o644, 8), 100);
  header.write(octal(size, 12), 124);
  header.write(' '.repeat(8), 148);
  header.write(kind, 156);
  header.write('ustar\u000000', 257);
  header.write(prefix, 345);
  const sum = header.reduce((all, byte) => all + byte, 0);
  header.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148);
  if (damaged) {
    header.write('x', 0);
  }
  return header;
}

export const tarOf = (entries: readonly TarEntry[]): Buffer =>
  Buffer.concat([
    ...entries.flatMap((entry) => {
      const data = Buffer.from(entry.data ?? '');
      const padding = Buffer.alloc((BLOCK - (data.length % BLOCK)) % BLOCK);
      return [headerOf(entry, entry.size ?? data.length), data, padding];
    }),
    Buffer.alloc(2 * BLOCK),
  ]);

const escaped = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const tags = (values: Record<string, string | number>) =>
  Object.entries(values)
    .map(([name, value]) => `<${name}>${escaped(String(value))}</${name}>`)
    .join('');
const xml = (body: string) => `<?xml version="1.0" encoding="UTF-8"?>\n${body}`;

interface BackupFile {
  name: string;
  bytes: Buffer;
  area?: 'content' | 'intro';
  isMain?: boolean;
  /** The list names it, and the backup does not have it. */
  isMissing?: boolean;
}
export interface BackupActivity {
  kind: string;
  name: string;
  /** What its own file says, such as `content` or `externalurl`. */
  values?: Record<string, string>;
  files?: BackupFile[];
  isHidden?: boolean;
  availability?: string;
}
interface BackupSection {
  name?: string;
  summary?: string;
  pictures?: BackupFile[];
  isHidden?: boolean;
  activities?: BackupActivity[];
}
export interface Backup {
  title?: string;
  summary?: string;
  sections?: BackupSection[];
  /** Put in after all others, or in the place of one with the same name. */
  more?: TarEntry[];
}

const CONTEXT = 1000;
const hashOf = (bytes: Buffer) => createHash('sha1').update(bytes).digest('hex');

/** The files of a backup, as Moodle 4 lays them out. Only what an import could look at is there. */
export function entriesOf({
  title = 'Fire safety',
  summary = '',
  sections = [],
  more = [],
}: Backup): TarEntry[] {
  const entries: TarEntry[] = [];
  const listed: string[] = [];
  const add = (name: string, body: string) => entries.push({ name, data: xml(body) });
  const addFile = (file: BackupFile, where: Record<string, string | number>) => {
    const contenthash = hashOf(file.bytes);
    const about = { filepath: '/', filename: file.name, sortorder: file.isMain ? 1 : 0 };
    listed.push(`<file id="1">${tags({ contenthash, ...where, ...about })}</file>`);
    if (!file.isMissing) {
      entries.push({ name: `files/${contenthash.slice(0, 2)}/${contenthash}`, data: file.bytes });
    }
  };
  let moduleid = 0;
  const activities: string[] = [];
  const sectionList = sections.map((section, number) => {
    const sectionid = number + 1;
    const ids = (section.activities ?? []).map((activity) => {
      moduleid += 1;
      const { kind, name, values = {}, isHidden, availability = '$@NULL@$' } = activity;
      const directory = `activities/${kind}_${moduleid}`;
      const about = { moduleid, sectionid, modulename: kind, title: name, directory };
      activities.push(`<activity>${tags(about)}</activity>`);
      const contextid = CONTEXT + moduleid;
      add(
        `${directory}/${kind}.xml`,
        `<activity id="1" moduleid="${moduleid}" modulename="${kind}" contextid="${contextid}"><${kind} id="1">${tags({ name, ...values })}</${kind}></activity>`,
      );
      const settings = {
        // Moodle hides all that is in a hidden section, and keeps what it was before.
        visible: isHidden || section.isHidden ? 0 : 1,
        visibleold: isHidden ? 0 : 1,
        ...{ visibleoncoursepage: 1, availability },
      };
      add(`${directory}/module.xml`, `<module id="${moduleid}">${tags(settings)}</module>`);
      for (const file of activity.files ?? []) {
        const filearea = file.area ?? 'content';
        addFile(file, { contextid, component: `mod_${kind}`, filearea, itemid: 0 });
      }
      return moduleid;
    });
    const directory = `sections/section_${sectionid}`;
    const about = {
      number,
      name: section.name ?? '$@NULL@$',
      summary: section.summary ?? '',
      summaryformat: 1,
      sequence: ids.join(','),
      visible: section.isHidden ? 0 : 1,
    };
    add(`${directory}/section.xml`, `<section id="${sectionid}">${tags(about)}</section>`);
    for (const file of section.pictures ?? []) {
      const where = { contextid: 1, component: 'course', filearea: 'section', itemid: sectionid };
      addFile(file, where);
    }
    return `<section>${tags({ sectionid, title: section.name ?? number, directory })}</section>`;
  });
  add('course/course.xml', `<course id="1">${tags({ fullname: title, summary })}</course>`);
  add('files.xml', `<files>${listed.join('')}</files>`);
  add(
    'moodle_backup.xml',
    `<moodle_backup><information><contents><activities>${activities.join('')}</activities><sections>${sectionList.join('')}</sections><course>${tags({ directory: 'course' })}</course></contents></information></moodle_backup>`,
  );
  // One upload can be in two places. Its bytes are in the backup once.
  return [...new Map([...entries, ...more].map((entry) => [entry.name, entry])).values()];
}

/** As Moodle makes it, and as it did before. */
export const mbz = (backup: Backup): Buffer => gzipSync(tarOf(entriesOf(backup)));
export const oldMbz = (backup: Backup): Buffer =>
  buildZip(entriesOf(backup).map(({ name, data }) => ({ name, data })));

/** Does something with bytes as a file on the disk. */
export async function withFile<T>(bytes: Buffer, work: (path: string) => Promise<T>): Promise<T> {
  const folder = await mkdtemp(join(tmpdir(), 'lms-moodle-'));
  try {
    const path = join(folder, 'backup');
    await writeFile(path, bytes);
    return await work(path);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
