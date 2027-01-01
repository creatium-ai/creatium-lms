import { setImmediate } from 'node:timers/promises';
import { PERSON_FILES, type GivenTable, type PersonFile, type TakeRows } from '@open-lms/db';
import { pageEnd, pageStart, sectionEnd, sectionRow, sectionStart } from './page.js';
import { type Section } from './section.js';
import { SECTIONS } from './sections.js';
import { zipWriter, type ZipEntry } from './zip-writer.js';

export const PAGE_NAME = 'index.html';
const nameOf = (file: PersonFile): string => `${file}.json`;

/** Writes the rows of one table after the other, as one list each, in one JSON file. */
function jsonFile(entry: ZipEntry) {
  let lists = 0;
  let rows = 0;
  return {
    async startList(as: string) {
      await entry.write(`${lists === 0 ? '{' : '\n],'}\n${JSON.stringify(as)}: [`);
      lists += 1;
      rows = 0;
    },
    async add(row: unknown, large = false) {
      // Cleaning, writing JSON and making ZIP bytes can each take a full turn.
      if (large) {
        await setImmediate();
      }
      const text = `${rows === 0 ? '' : ','}\n${JSON.stringify(row)}`;
      if (large) {
        await setImmediate();
      }
      await entry.write(text);
      rows += 1;
    },
    end: () => entry.write(lists === 0 ? '{}\n' : '\n]\n}\n'),
  };
}

interface Open {
  given: GivenTable;
  section: Section;
  rows: number;
}

/** The ZIP of one person's data: a page to read, and the same in full as JSON. */
export function personFile(at: Date, most?: number) {
  const zip = zipWriter(at, most);
  const page = zip.file(PAGE_NAME);
  const files = new Map(PERSON_FILES.map((name) => [name, jsonFile(zip.file(nameOf(name)))]));
  let open: Open | undefined;
  let hasOwnWords = false;

  const endSection = async () => {
    if (open) {
      await page.write(sectionEnd(open.section, open.rows, nameOf(open.given.file)));
    }
  };
  const startSection = async (given: GivenTable): Promise<Open> => {
    hasOwnWords ||= given.onlyForOneself === true;
    await (open ? endSection() : page.write(pageStart(at)));
    const section = SECTIONS[given.as];
    await page.write(sectionStart(section));
    await files.get(given.file)?.startList(given.as);
    return { given, section, rows: 0 };
  };
  const take: TakeRows = async (given, rows) => {
    if (open?.given !== given) {
      open = await startSection(given);
    }
    for (const row of rows) {
      await files.get(given.file)?.add(row, given.large !== undefined);
      await page.write(sectionRow(open.section, row));
    }
    open.rows += rows.length;
  };
  const finish = async (): Promise<Buffer[]> => {
    await endSection();
    await page.write(pageEnd(hasOwnWords));
    for (const file of files.values()) {
      await file.end();
    }
    return zip.finish();
  };
  return { take, finish };
}
