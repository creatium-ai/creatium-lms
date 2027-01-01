import {
  FileName,
  LESSON_FILE_TYPES,
  type LessonFileType,
  type MoodleLeftOut,
  PICTURE_MAX_BYTES,
  type VideoType,
} from '@open-lms/contracts';
import { lessonFileTypeOf } from '../../lesson-files/type-of.js';
import { drawnAnew } from '../../modules/course-picture/encode.js';
import { looksLike } from '../../routes/picture.js';
import { type ByteSource, probeVideo, Refused } from '../../videos/probe/index.js';
import { type TakenHere } from '../check-videos.js';
import { type ItemContentInFile } from '../format.js';
import { lessonFileName, pictureName, type PictureType, videoName } from '../names.js';
import { type Archive } from './archive.js';
import { type DraftFiles } from './draft.js';
import { type MoodleFile } from './stored-files.js';

export type Why = MoodleLeftOut['why'];
type FileLesson = Extract<ItemContentInFile, { kind: 'file' | 'video-file' }>;

const PICTURES: readonly PictureType[] = ['image/png', 'image/jpeg', 'image/webp'];
/** A photo from a camera. It is made smaller, as the browser does with one that is uploaded. */
const MAX_DRAWN_BYTES = 20 * 1024 ** 2;
/** Each takes a moment to draw, and stays in memory until the course is there. */
const MAX_DRAWN = 100;
const COMPLETION_PERCENT = 90;

const isLessonFile = (type: LessonFileType | VideoType): type is LessonFileType =>
  (LESSON_FILE_TYPES as readonly string[]).includes(type);

/** What a file is, by its bytes alone. Null for one that is no lesson here. */
async function typeOf(source: ByteSource): Promise<LessonFileType | VideoType | null> {
  const type = await lessonFileTypeOf(source);
  if (type) {
    return type;
  }
  try {
    return (await probeVideo(source)).contentType;
  } catch (err) {
    if (err instanceof Refused) {
      return null;
    }
    throw err;
  }
}

/** Takes files of a backup into a course file, each once however often the course has it. */
export class Uploads {
  private readonly pictures = new Map<string, string | undefined>();
  private readonly lessons = new Map<string, FileLesson | Why>();
  private drawn = 0;
  private taken = 0;

  constructor(
    private readonly archive: Archive,
    private readonly draft: DraftFiles,
    private readonly here: TakenHere,
  ) {}

  /** The name of a picture in the course file. Undefined when no page here can show it. */
  async picture({ path }: MoodleFile): Promise<string | undefined> {
    if (!this.pictures.has(path)) {
      this.pictures.set(path, await this.takePicture(path));
    }
    return this.pictures.get(path);
  }

  /** The lesson a file is, or why it is none. */
  async lesson(file: MoodleFile): Promise<FileLesson | Why> {
    const taken = this.lessons.get(file.path) ?? (await this.takeLesson(file));
    this.lessons.set(file.path, taken);
    return taken;
  }

  private async takePicture(path: string): Promise<string | undefined> {
    const size = this.archive.has(path) ? this.archive.sizeOf(path) : 0;
    if (size === 0 || size > MAX_DRAWN_BYTES) {
      return undefined;
    }
    const bytes = await this.archive.read(path, MAX_DRAWN_BYTES);
    const type = PICTURES.find((one) => looksLike(one, bytes));
    const number = this.pictures.size + 1;
    if (!type) {
      return undefined;
    }
    if (size > PICTURE_MAX_BYTES) {
      return this.drawSmaller(bytes, number);
    }
    const name = pictureName(number, type);
    this.draft.addStored(name, path);
    return name;
  }

  private async drawSmaller(bytes: Buffer, number: number): Promise<string | undefined> {
    if (this.drawn === MAX_DRAWN) {
      return undefined;
    }
    this.drawn += 1;
    // What cannot be drawn is no whole picture, or has more in it than is ever shown.
    const smaller = await drawnAnew(bytes).catch(() => undefined);
    if (!smaller) {
      return undefined;
    }
    const name = pictureName(number, 'image/webp');
    this.draft.addBytes(name, smaller.bytes);
    return name;
  }

  private async takeLesson({ name: given, path }: MoodleFile): Promise<FileLesson | Why> {
    if (!this.archive.has(path)) {
      return 'missing';
    }
    const type = await this.archive.lookAt(path, typeOf);
    if (!type) {
      return type === null ? 'file_type' : 'too_large';
    }
    const isFile = isLessonFile(type);
    const most = isFile ? this.here.maxLessonFileBytes : this.here.maxVideoBytes;
    if (this.archive.sizeOf(path) > most) {
      return 'too_large';
    }
    this.taken += 1;
    const file = isFile ? lessonFileName(this.taken, type) : videoName(this.taken, type);
    const name = FileName.safeParse(given).data ?? file.replace('/', '-');
    this.draft.addStored(file, path);
    return isFile
      ? { kind: 'file', file, name }
      : { kind: 'video-file', file, name, completionPercent: COMPLETION_PERCENT, captions: [] };
  }
}
