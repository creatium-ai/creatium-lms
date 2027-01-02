import { MAX_COURSE_ITEMS, MAX_COURSE_MODULES } from '@open-lms/contracts';
import { refusedFile } from '../refused.js';
import { type Archive } from './archive.js';
import { isSectionRestricted } from './restricted.js';
import { allAt, at, type Element, textAt, type XmlReader } from './xml.js';

const BACKUP_XML = 'moodle_backup.xml';
const COURSE_FOLDER = /^course$/;
const SECTION_FOLDER = /^sections\/section_\d{1,19}$/;
const ACTIVITY_FOLDER = /^activities\/[a-z0-9_]{1,60}_\d{1,19}$/;
/** A section in a section. What is in it has a section of its own in the backup. */
const SUBSECTION = 'subsection';
const HIDDEN = '0';
/** Far more than a course here can have, as what has no like here is listed as well. */
const TIMES = 10;
export const MAX_SECTIONS = TIMES * MAX_COURSE_MODULES;
export const MAX_ACTIVITIES = TIMES * MAX_COURSE_ITEMS;

/** One thing in the course, as the backup lists it. Nothing of it is read yet. */
export interface Activity {
  id: string;
  sectionId: string;
  /** Such as `page` or `quiz`. */
  kind: string;
  title: string;
  folder: string;
}

export interface Section {
  id: string;
  title: string;
  isHidden: boolean;
  /** Whether only some people can open it, or only on some days. */
  isRestricted: boolean;
  summary: string;
  format: string;
  activities: Activity[];
}

export interface Outline {
  title: string;
  summary: string;
  format: string;
  sections: Section[];
}

/** A folder from the list, held to where Moodle puts it. It is only ever looked up by name. */
function folderOf(listed: Element, pattern: RegExp): string {
  const folder = textAt(listed, 'directory');
  if (!pattern.test(folder)) {
    throw refusedFile('The backup lists a folder that Moodle does not make', BACKUP_XML);
  }
  return folder;
}

/** Each section and each activity is there once, and there are not too many of them. */
function checkListed(listed: readonly Element[], id: string, most: number): void {
  const isOnce = new Set(listed.map((one) => textAt(one, id))).size === listed.length;
  if (listed.length > most || !isOnce) {
    throw refusedFile('The backup lists more than one course can have', BACKUP_XML);
  }
}

const activityOf = (listed: Element): Activity => ({
  id: textAt(listed, 'moduleid'),
  sectionId: textAt(listed, 'sectionid'),
  kind: textAt(listed, 'modulename'),
  title: textAt(listed, 'title'),
  folder: folderOf(listed, ACTIVITY_FOLDER),
});

/** The activities of each section, by its id. */
function bySection(activities: readonly Activity[]): Map<string, Activity[]> {
  const sections = new Map<string, Activity[]>();
  for (const activity of activities.filter(({ kind }) => kind !== SUBSECTION)) {
    const own = sections.get(activity.sectionId) ?? [];
    own.push(activity);
    sections.set(activity.sectionId, own);
  }
  return sections;
}

/** In the order of the section. What the section does not name comes after the rest. */
function inOrder(activities: readonly Activity[], sequence: string): Activity[] {
  const order = new Map(sequence.split(',').map((id, place) => [id.trim(), place]));
  const placeOf = ({ id }: Activity) => order.get(id) ?? order.size;
  return [...activities].sort((a, b) => placeOf(a) - placeOf(b));
}

const numberOf = (text: string): number => (/^\d{1,9}$/.test(text) ? Number(text) : 0);

/** Moodle shows this name for a section that was given none. */
const titleOf = (name: string, number: number): string =>
  name || (number === 0 ? 'General' : `Section ${number}`);

interface Numbered extends Section {
  number: number;
}

async function sectionOf(
  xml: XmlReader,
  listed: Element,
  own: readonly Activity[],
): Promise<Numbered> {
  const section = await xml.read(`${folderOf(listed, SECTION_FOLDER)}/section.xml`);
  const number = numberOf(textAt(section, 'number'));
  return {
    id: textAt(listed, 'sectionid'),
    number,
    title: titleOf(textAt(section, 'name'), number),
    isHidden: textAt(section, 'visible') === HIDDEN,
    isRestricted: isSectionRestricted(section),
    summary: textAt(section, 'summary'),
    format: textAt(section, 'summaryformat'),
    activities: inOrder(own, textAt(section, 'sequence')),
  };
}

/** What the course is called and says of itself. A backup of one section has no such file. */
async function aboutCourse(xml: XmlReader, backup: Element, contents: Element | undefined) {
  const listed = at(contents, 'course');
  const folder = listed && folderOf(listed, COURSE_FOLDER);
  const course = folder ? await xml.find(`${folder}/course.xml`) : undefined;
  return {
    title: textAt(course, 'fullname') || textAt(backup, 'information', 'original_course_fullname'),
    summary: textAt(course, 'summary'),
    format: textAt(course, 'summaryformat'),
  };
}

/** Reads what the backup has, in the order of the course. */
export async function outlineOf(archive: Archive, xml: XmlReader): Promise<Outline> {
  if (!archive.has(BACKUP_XML)) {
    throw refusedFile('This is not the backup of a Moodle course', BACKUP_XML);
  }
  const backup = await xml.read(BACKUP_XML);
  const contents = at(backup, 'information', 'contents');
  const listedSections = allAt(contents, 'section', 'sections');
  const listedActivities = allAt(contents, 'activity', 'activities');
  checkListed(listedSections, 'sectionid', MAX_SECTIONS);
  checkListed(listedActivities, 'moduleid', MAX_ACTIVITIES);
  const activities = bySection(listedActivities.map(activityOf));
  const sections: Numbered[] = [];
  for (const listed of listedSections) {
    const own = activities.get(textAt(listed, 'sectionid')) ?? [];
    sections.push(await sectionOf(xml, listed, own));
  }
  sections.sort((a, b) => a.number - b.number);
  return { ...(await aboutCourse(xml, backup, contents)), sections };
}
