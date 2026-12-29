import { randomUUID } from 'node:crypto';
import { VIDEO_PART_BYTES } from '@open-lms/contracts';
import {
  type CourseContentValues,
  type CourseFromFile,
  type ItemContentValues,
  type NewCourseItem,
  type NewPackageRow,
  type NewVideoFile,
} from '@open-lms/db';
import { toValues } from '../routes/library.js';
import { toPageValues } from '../routes/page-values.js';

import { type CheckedFile } from './check-file.js';
import { type CheckedPackage } from './check-packages.js';
import { type ComingAlong, type CourseFile, isTool } from './format.js';
import { type Places, type Uploaded } from './store-uploads.js';

interface Made {
  checked: CheckedFile;
  places: Places;
  uploaded: Uploaded;
}

/** Turns what a lesson plays into columns, and collects the page or package each one has. */
class Lessons {
  readonly pages: CourseFromFile['pages'] = [];
  readonly packages: NewPackageRow[] = [];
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
        this.addPackage(content.package, itemId);
        if ('page' in content && content.page) {
          return toPageValues({ kind: content.kind, pageId: this.addPage(content.page) });
        }
        return { kind: content.kind, contentUrl: null, completionRule: 'content_reports' };
      default:
        return toValues(content) as ItemContentValues;
    }
  }

  private addPage(name: string): string {
    const id = randomUUID();
    this.pages.push({ id, read: () => this.made.checked.written.readPage(name) });
    return id;
  }

  /** The lessons come in the order in which they were checked. */
  private addPackage(folder: string, itemId: string | null): void {
    const turn = this.turns.get(folder) as { from: CheckedPackage; next: number };
    const { totalBytes, played } = turn.from;
    this.packages.push({
      ...played[turn.next],
      ...{ id: randomUUID(), itemId, totalBytes },
      storagePrefix: this.made.places.packages.get(folder) as string,
      files: this.made.uploaded.packages.get(folder) ?? [],
    });
    turn.next += 1;
  }
}

function videoOf({ checked, places, uploaded }: Made): NewVideoFile | undefined {
  const { video } = checked;
  if (!video || !places.video || !uploaded.video) {
    return undefined;
  }
  const { content, size: byteSize, captions } = video;
  const { completionPercent, name: fileName } = content;
  const about = { fileName, byteSize, partSize: VIDEO_PART_BYTES, completionPercent, captions };
  return { ...places.video, ...uploaded.video, ...about };
}

const coverOf = (cover: CourseFile['cover']) => ({
  thumbnailUrl: cover && 'address' in cover ? cover.address : null,
  coverPhoto: cover && 'photo' in cover ? cover.photo : null,
});

function contentOf({ content }: CourseFile, lessons: Lessons): CourseContentValues | null {
  // An uploaded video is not at an address.
  if (content && isTool(content)) {
    return lessons.choice(content) ?? null;
  }
  const isPlain = content && content.kind !== 'video-file';
  return isPlain ? lessons.valuesOf(content, null) : null;
}

const modulesOf = ({ modules }: CourseFile, lessons: Lessons): CourseFromFile['modules'] =>
  modules?.map(({ title, lessons: all }) => ({
    title,
    items: all.flatMap(({ content, title, description }): NewCourseItem[] => {
      const id = randomUUID();
      const about = { id, title, description: description || null };
      const values = isTool(content) ? lessons.choice(content) : lessons.valuesOf(content, id);
      return values ? [{ ...about, content: values }] : [];
    }),
  })) ?? null;

/** The course to be made, once everything that was uploaded with it is stored. */
export function newCourse(id: string, made: Made): CourseFromFile {
  const { course, written, bytes } = made.checked;
  const { title, description, objectives, category, inOrder } = course;
  const lessons = new Lessons(made);
  const video = videoOf(made);
  return {
    ...{ id, title, objectives, inOrder, bytes },
    // Empty is the same as none, as in any other save.
    ...{ description: description || null, category: category || null },
    ...coverOf(course.cover),
    ...(written.cover && { cover: written.cover }),
    content: contentOf(course, lessons),
    modules: modulesOf(course, lessons),
    pictures: written.pictures,
    pages: lessons.pages,
    packages: lessons.packages,
    ...(video && { video }),
  };
}
