import {
  cutText,
  MAX_COURSE_ITEMS,
  MAX_COURSE_MODULES,
  MAX_DESCRIPTION_LENGTH,
  MAX_MODULE_ITEMS,
  MAX_MOODLE_LEFT_OUT,
  type ImportedMoodleCourse,
  type MoodleLeftOut,
} from '@open-lms/contracts';
import { type ZipListing } from '../../scorm/package/zip.js';
import { type TakenHere } from '../check-videos.js';
import { type CourseFile } from '../format.js';
import { headerOf } from '../version.js';
import { Archive } from './archive.js';
import { DraftFiles } from './draft.js';
import { linesOf } from './html/page.js';
import {
  canBeLesson,
  isRestricted,
  type Lesson,
  lessonFrom,
  type Made,
  oneLineOf,
  pageFrom,
  shortened,
  titleOf,
  type Tools,
} from './lessons.js';
import { type Outline, outlineOf, type Section } from './outline.js';
import { sectionArea, StoredFiles } from './stored-files.js';
import { Uploads } from './uploads.js';
import { XmlReader } from './xml.js';

type LeftOut = ImportedMoodleCourse['leftOut'];
type Module = NonNullable<CourseFile['modules']>[number];

const FILES_XML = 'files.xml';
/** What is never one of ours can have a long name too. */
const MAX_KIND = 60;
const COURSE = 'Course';

/** What of the backup is not in the draft. All of it is counted, and the first are named. */
class LeftOutList {
  readonly all: LeftOut = { count: 0, first: [] };

  add(one: MoodleLeftOut): void {
    this.all.count += 1;
    if (this.all.first.length < MAX_MOODLE_LEFT_OUT) {
      this.all.first.push(one);
    }
  }
}

class Converter {
  readonly leftOut = new LeftOutList();
  private readonly modules: Module[] = [];
  private lessons = 0;

  constructor(private readonly tools: Tools) {}

  async modulesOf(sections: readonly Section[]): Promise<Module[]> {
    for (const section of sections) {
      await this.addSection(section);
    }
    return this.modules;
  }

  /** A section where nothing is a lesson here gives no module. */
  private async addSection(section: Section): Promise<void> {
    const title = titleOf(section.title, 'Section');
    const module: Module = { title, lessons: [], ...(section.isHidden && { hidden: true }) };
    const itself = { title, kind: 'section' };
    if (section.summary) {
      await this.add(module, itself, () => this.summaryOf(section, title));
    }
    if (isRestricted(section.availability)) {
      this.leftOut.add({ section: title, ...itself, why: 'restriction' });
    }
    for (const activity of section.activities) {
      const about = {
        title: titleOf(activity.title, 'Untitled'),
        kind: cutText(oneLineOf(activity.kind), MAX_KIND),
      };
      if (canBeLesson(activity.kind)) {
        await this.add(module, about, () => lessonFrom(this.tools, activity, section.isHidden));
      } else {
        this.leftOut.add({ section: title, ...about, why: 'activity' });
      }
    }
    if (module.lessons.length > 0) {
      this.modules.push(module);
    }
  }

  private async add(
    module: Module,
    about: Pick<MoodleLeftOut, 'title' | 'kind'>,
    make: () => Promise<Made>,
  ): Promise<void> {
    const made: Made = this.hasPlace(module.lessons) ? await make() : { whys: ['no_place'] };
    for (const why of made.whys) {
      this.leftOut.add({ section: module.title, ...about, why });
    }
    if (made.lesson) {
      module.lessons.push(made.lesson);
      this.lessons += 1;
    }
  }

  private hasPlace(lessons: readonly Lesson[]): boolean {
    return (
      this.modules.length < MAX_COURSE_MODULES &&
      lessons.length < MAX_MODULE_ITEMS &&
      this.lessons < MAX_COURSE_ITEMS
    );
  }

  /** What a section says of itself is its first lesson, when it says anything. */
  private async summaryOf(section: Section, title: string): Promise<Made> {
    const { id, summary, format } = section;
    const text = { text: summary, format, area: sectionArea(id) };
    const { page, whys } = await pageFrom(this.tools, text);
    return page
      ? { lesson: { title, description: null, content: { kind: 'page', page } }, whys }
      : { whys: whys.filter((why) => why !== 'empty') };
  }
}

function aboutCourse({ title: given, summary, format }: Outline, leftOut: LeftOutList) {
  const title = titleOf(given, COURSE);
  const lost = { any: false };
  const onLost = () => {
    lost.any = true;
  };
  const lines = linesOf(summary, format, onLost).map(oneLineOf);
  const words = lines.filter(Boolean).join('\n\n');
  const shown = shortened(words, MAX_DESCRIPTION_LENGTH);
  if (shown !== words || lost.any) {
    leftOut.add({ section: null, title, kind: 'course', why: 'parts' });
  }
  return { title, description: shown || null };
}

/**
 * Reads the backup of a Moodle course as a course file of ours. What has no like here is left out
 * and named. Everything a course file is checked for is checked after this, as in any import.
 */
export async function convertMoodle(
  path: string,
  here: TakenHere,
): Promise<{ listing: ZipListing; leftOut: LeftOut }> {
  const archive = await Archive.open(path);
  const xml = new XmlReader(archive);
  const outline = await outlineOf(archive, xml);
  const files = new StoredFiles(await xml.find(FILES_XML));
  const draft = new DraftFiles(archive);
  const uploads = new Uploads(archive, draft, here);
  const converter = new Converter({ xml, files, uploads, draft });
  const about = aboutCourse(outline, converter.leftOut);
  const modules = await converter.modulesOf(outline.sections);
  const course: CourseFile = {
    ...headerOf(modules),
    ...about,
    objectives: [],
    category: null,
    inOrder: false,
    cover: null,
    content: null,
    modules: modules.length > 0 ? modules : null,
  };
  return { listing: draft.listing(course), leftOut: converter.leftOut.all };
}
