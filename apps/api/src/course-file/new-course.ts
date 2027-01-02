import { randomUUID } from 'node:crypto';
import { VIDEO_PART_BYTES } from '@open-lms/contracts';
import {
  type CourseFromFile,
  type FileOfLesson,
  type ItemContentValues,
  type NewCourseItem,
  type NewPackageRow,
  type NewVideoFile,
  type ProbedVideo,
  ruleOfPackage,
} from '@open-lms/db';
import { toAssignmentValues } from '../routes/assignment-values.js';
import { toCollectionValues } from '../routes/collection-values.js';
import { toFileValues } from '../routes/file-values.js';
import { toValues } from '../routes/library.js';
import { toPageValues } from '../routes/page-values.js';
import { toPollValues } from '../routes/poll-values.js';
import { toQuestionSetValues } from '../routes/question-set-values.js';
import { SESSION_VALUES, toDateValues } from '../routes/session-shapes.js';

import { type CheckedFile } from './check-file.js';
import { type CheckedPackage } from './check-packages.js';
import { type ComingAlong, type CourseFile, isTool, type NamedFile } from './format.js';
import { type UploadedVideo } from './check-videos.js';
import { newlyNumbered, openingFromFile } from './opening.js';
import { NewQuestions } from './questions.js';
import { type Place, type Places, type Uploaded } from './store-uploads.js';

interface Made {
  checked: CheckedFile;
  places: Places;
  uploaded: Uploaded;
}

function placeOf(places: Places['lessonFiles'], file: string): Place {
  const place = places.get(file);
  if (!place) {
    throw new Error(`${file} was not stored`);
  }
  return place;
}

type Asked = Extract<ComingAlong, { kind: 'poll' | 'assignment' }>;
const isAsked = (content: ComingAlong): content is Asked =>
  content.kind === 'poll' || content.kind === 'assignment';

/** What its author wrote for learners to answer or hand in. */
const askedValues = (content: Asked): ItemContentValues =>
  content.kind === 'poll' ? toPollValues(content) : toAssignmentValues(content);

type PlayedContent = Extract<ComingAlong, { package: string }>;

/** Turns what a lesson plays into columns, and collects the page or package each one has. */
class Lessons {
  readonly pages: CourseFromFile['pages'] = [];
  readonly packages: NewPackageRow[] = [];
  readonly questions = new NewQuestions();
  private readonly turns: ReadonlyMap<string, { from: CheckedPackage; next: number }>;

  constructor(private readonly made: Made) {
    const { packages } = made.checked;
    this.turns = new Map(packages.map((from) => [from.folder, { from, next: 0 }]));
  }

  choice(content: { choice?: string }) {
    return content.choice ? this.made.checked.tools?.get(content.choice) : undefined;
  }

  /** `itemId`: null for what the course itself plays. */
  valuesOf(content: ComingAlong, itemId: string | null): ItemContentValues {
    switch (content.kind) {
      case 'page':
        return toPageValues({ kind: content.kind, pageId: this.addPage(content.page) });
      case 'scorm':
      case 'cmi5':
        return this.packageValues(content, itemId);
      case 'video-file':
        return this.videoValues(content);
      case 'file':
        return this.fileValues(content);
      case 'session':
        return SESSION_VALUES;
      case 'questions':
        return toQuestionSetValues(this.questions.toSet(content));
      case 'collection':
        return toCollectionValues(content);
      default:
        return isAsked(content) ? askedValues(content) : (toValues(content) as ItemContentValues);
    }
  }

  private packageValues(content: PlayedContent, itemId: string | null): ItemContentValues {
    const { kind } = content;
    const completionRule = this.addPackage(content.package, itemId);
    const pageId = 'page' in content && content.page ? this.addPage(content.page) : null;
    return { kind, contentUrl: null, completionRule, pageId };
  }

  private fileValues({ file, more }: { file: string; more?: NamedFile[] }) {
    const idOf = (one: { file: string }) => placeOf(this.made.places.lessonFiles, one.file).id;
    const fileId = idOf({ file });
    return toFileValues({ fileId, ...(more && { moreFileIds: more.map(idOf) }) });
  }

  private videoValues({ file, completionPercent }: UploadedVideo): ItemContentValues {
    const { places, uploaded } = this.made;
    return {
      ...{ kind: 'video', contentUrl: null, completionRule: 'watched_share', completionPercent },
      durationSeconds: uploaded.videos.get(file)?.durationSeconds,
      videoId: places.videos.get(file)?.id,
    };
  }

  private addPage(name: string): string {
    const id = randomUUID();
    this.pages.push({ id, read: () => this.made.checked.written.readPage(name) });
    return id;
  }

  /** How it is done. The lessons come in the order in which they were checked. */
  private addPackage(folder: string, itemId: string | null) {
    const turn = this.turns.get(folder) as { from: CheckedPackage; next: number };
    const { totalBytes, played } = turn.from;
    const one = played[turn.next];
    this.packages.push({
      ...one,
      ...{ id: randomUUID(), itemId, totalBytes },
      storagePrefix: this.made.places.packages.get(folder) as string,
      files: this.made.uploaded.packages.get(folder) ?? [],
    });
    turn.next += 1;
    return ruleOfPackage('scormVersion' in one ? one.scormVersion : undefined);
  }
}

const videosOf = ({ checked, places, uploaded }: Made): NewVideoFile[] =>
  checked.videos.map(({ content: { file, name: fileName }, size: byteSize, captions }) => ({
    ...(places.videos.get(file) as { id: string; storageKey: string }),
    ...(uploaded.videos.get(file) as ProbedVideo),
    ...{ fileName, byteSize, partSize: VIDEO_PART_BYTES, captions },
  }));

const lessonFilesOf = ({ checked, places, uploaded }: Made): FileOfLesson[] =>
  checked.lessonFiles.map(({ content: { file, name: fileName }, size: byteSize }) => ({
    ...placeOf(places.lessonFiles, file),
    ...{ fileName, byteSize },
    contentType: uploaded.lessonFiles.get(file) as FileOfLesson['contentType'],
  }));

const coverOf = (cover: CourseFile['cover']) => ({
  thumbnailUrl: cover && 'address' in cover ? cover.address : null,
  coverPhoto: cover && 'photo' in cover ? cover.photo : null,
});

function contentOf({ content }: CourseFile, lessons: Lessons): CourseFromFile['content'] {
  if (content && isTool(content)) {
    return lessons.choice(content) ?? null;
  }
  return content ? lessons.valuesOf(content, null) : null;
}

function modulesOf({ modules }: CourseFile, lessons: Lessons): CourseFromFile['modules'] {
  if (!modules) {
    return null;
  }
  const numbered = newlyNumbered(modules);
  const ids = numbered.lessons.values();
  return modules.map(({ opens, lessons: all, ...module }, at) => ({
    ...module,
    // Made here, and never read from the file.
    id: numbered.modules[at],
    ...openingFromFile(opens, numbered),
    items: all.flatMap(({ content, title, description, opens: own, ...marks }): NewCourseItem[] => {
      const id = ids.next().value as string;
      const opening = openingFromFile(own, numbered);
      const about = { id, title, ...marks, ...opening, description: description || null };
      const values = isTool(content) ? lessons.choice(content) : lessons.valuesOf(content, id);
      const dates = content.kind === 'session' && { dates: content.dates.map(toDateValues) };
      return values ? [{ ...about, content: values, ...dates }] : [];
    }),
  }));
}

/** The course to be made, once everything that was uploaded with it is stored. */
export function newCourse(id: string, made: Made): CourseFromFile {
  const { course, written, bytes } = made.checked;
  const { title, description, objectives, category, inOrder, outlineLayout } = course;
  const lessons = new Lessons(made);
  return {
    ...{ id, title, objectives, inOrder, outlineLayout, bytes },
    // Empty is the same as none, as in any other save.
    ...{ description: description || null, category: category || null },
    ...coverOf(course.cover),
    ...(written.cover && { cover: written.cover }),
    content: contentOf(course, lessons),
    modules: modulesOf(course, lessons),
    pictures: written.pictures,
    pages: lessons.pages,
    packages: lessons.packages,
    questions: lessons.questions.made,
    videos: videosOf(made),
    lessonFiles: lessonFilesOf(made),
  };
}
