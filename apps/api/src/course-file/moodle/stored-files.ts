import { allAt, type Element, textAt } from './xml.js';

/** A file in the backup, as its list names it. */
export interface MoodleFile {
  /** What its author called it. */
  name: string;
  /** Where its bytes are in the backup. */
  path: string;
  isMain: boolean;
}

const HASH = /^[0-9a-f]{40}$/;
/** Moodle lists every folder too, under this name. */
const FOLDER = '.';
const COURSE = 'course';
const SECTION = 'section';

/** Whose files they are: those of an activity, by its context, or those of a section. */
export const areaOf = (context: string, area: string): string => `${area}:${context}`;
export const sectionArea = (sectionId: string): string => areaOf(sectionId, SECTION);

function areaIn(file: Element): string {
  const area = textAt(file, 'filearea');
  const isSection = textAt(file, 'component') === COURSE && area === SECTION;
  return areaOf(textAt(file, isSection ? 'itemid' : 'contextid'), area);
}

/** The path in a text, such as `@@PLUGINFILE@@/a%20b.png?time=1`, as the list has it. */
function placeIn(address: string): string | undefined {
  try {
    return decodeURIComponent(address.replace(/[?#].*$/, ''));
  } catch {
    return undefined;
  }
}

const isPlainName = (name: string) => name !== '' && name !== FOLDER;

/** All files of a backup that belong to something in the course, by where they belong. */
export class StoredFiles {
  private readonly areas = new Map<string, Map<string, MoodleFile>>();

  constructor(list: Element | undefined) {
    for (const file of allAt(list, 'file')) {
      this.add(file);
    }
  }

  in(area: string): MoodleFile[] {
    return [...(this.areas.get(area)?.values() ?? [])];
  }

  /** The file a text of this area names after `@@PLUGINFILE@@`. */
  at(area: string, address: string): MoodleFile | undefined {
    const place = placeIn(address);
    return place === undefined ? undefined : this.areas.get(area)?.get(place);
  }

  private add(file: Element): void {
    const [name, hash] = [textAt(file, 'filename'), textAt(file, 'contenthash')];
    if (!isPlainName(name) || !HASH.test(hash)) {
      return;
    }
    const area = areaIn(file);
    const files = this.areas.get(area) ?? new Map<string, MoodleFile>();
    files.set(`${textAt(file, 'filepath')}${name}`, {
      name,
      path: `files/${hash.slice(0, 2)}/${hash}`,
      isMain: textAt(file, 'sortorder') === '1',
    });
    this.areas.set(area, files);
  }
}
