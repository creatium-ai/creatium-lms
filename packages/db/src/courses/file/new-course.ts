import { type WrittenPage } from '../../lesson-pages/change.js';
import { type ProbedVideo } from '../../videos/attach.js';
import { type CourseContentValues, type CourseRow } from '../content-values.js';
import { type FileOfLesson } from './lesson-files.js';
import { type NewCoursePicture } from '../cover.js';
import { type Opening } from '../items/opening.js';
import { type QuestionInFile } from './questions.js';
import { type ItemContentValues } from '../modules/values.js';
import { type SessionDateValues } from '../sessions/rows.js';
import { type PackageFileRow } from '../package-files.js';
import type { ScormOrder } from '../scorm/order.js';
import { type ScormVersionName } from '../scorm/packages.js';

/** Read when it is written, so that only one is in memory. */
export type Later<T> = { id: string; read: () => Promise<T> };

interface PackageBase {
  id: string;
  /** The lesson that plays it. Null for a course without modules. */
  itemId: string | null;
  title: string;
  warnings: string[];
  totalBytes: number;
  storagePrefix: string;
  files: readonly PackageFileRow[];
}
export type NewPackageRow = PackageBase &
  (
    | {
        kind: 'scorm';
        scormVersion: ScormVersionName;
        launchHref: string;
        settings: Record<string, unknown>;
        lessonOrder?: ScormOrder;
      }
    | {
        kind: 'cmi5';
        /** As the text of its JSON: as objects, those of all packages take several times the memory. */
        structure: string;
      }
  );

export interface NewVideoFile extends ProbedVideo {
  id: string;
  storageKey: string;
  fileName: string;
  byteSize: number;
  partSize: number;
  captions: { language: string; read: () => Promise<string> }[];
}

export interface NewCourseItem extends Partial<Opening> {
  optional?: boolean;
  hidden?: boolean;
  textAbove?: string | null;
  id: string;
  title: string;
  description: string | null;
  content: ItemContentValues;
  /** Only a classroom session has them. Those that have begun by now are left out. */
  dates?: readonly SessionDateValues[];
}

/** Only an uploaded video has `videoId`, and no address. */
type OwnContent = CourseContentValues & { videoId?: string | null };

interface NewCourseModule extends Partial<Opening> {
  /** Left out, it gets one. Its lessons can name it in what they wait for. */
  id?: string;
  title: string;
  hidden?: boolean;
  textBelow?: string | null;
  items: NewCourseItem[];
}

/** A whole course that is not there yet. Its files are stored already. */
export interface CourseFromFile {
  id: string;
  title: string;
  description: string | null;
  objectives: string[];
  category: string | null;
  inOrder: boolean;
  /** Left out: a list of modules. */
  outlineLayout?: CourseRow['outlineLayout'];
  thumbnailUrl: string | null;
  coverPhoto: string | null;
  cover?: Later<NewCoursePicture>;
  /** What a course without modules plays. */
  content: OwnContent | null;
  modules: NewCourseModule[] | null;
  pictures: Later<NewCoursePicture>[];
  pages: Later<WrittenPage>[];
  packages: NewPackageRow[];
  /** Each uploaded video once, however many lessons play it. */
  videos: NewVideoFile[];
  /** Each PDF, Word file and slide deck once, however many lessons are it. */
  lessonFiles: FileOfLesson[];
  /** The questions its lessons ask, each once. They join the bank of the company. */
  questions: QuestionInFile[];
  /** What the company stores more with it. */
  bytes: number;
}

/**
 * `made_before`: its id has a course already, which stays as it is. `deleted`: that one is gone since.
 * `files_gone`: storing took so long that the files may have been swept away.
 */
export type CourseFromFileResult =
  { status: 'made' | 'made_before'; course: CourseRow } | { status: 'deleted' | 'files_gone' };
