import { randomUUID } from 'node:crypto';
import { sampleBook } from '../../../__tests__/page-seeds.js';
import { PART } from '../../../__tests__/video-seeds.js';
import { type CourseFromFile, type NewPackageRow, type NewVideoFile } from '../new-course.js';

/** What a course from a file has when the file says no more than its name. */
export const bareCourse = (changes: Partial<CourseFromFile> = {}): CourseFromFile => ({
  id: randomUUID(),
  title: 'Fire safety',
  description: null,
  objectives: [],
  category: null,
  inOrder: false,
  thumbnailUrl: null,
  coverPhoto: null,
  content: null,
  modules: null,
  pictures: [],
  pages: [],
  packages: [],
  videos: [],
  lessonFiles: [],
  questions: [],
  bytes: 0,
  ...changes,
});

/** An uploaded video whose file is stored already, with captions. */
export function videoFile(organisationId: string): NewVideoFile {
  const id = randomUUID();
  return {
    ...{ id, storageKey: `videos/${organisationId}/${id}`, fileName: 'video.mp4' },
    ...{ byteSize: 50, partSize: PART },
    ...{ contentType: 'video/mp4', codecs: 'avc1.64001f', durationSeconds: 7 },
    captions: [{ language: 'en', read: () => Promise.resolve('WEBVTT\n') }],
  };
}

/** What a course or a lesson has that plays it. */
export const playing = ({ id: videoId, durationSeconds }: NewVideoFile, completionPercent = 80) =>
  ({
    ...{ kind: 'video', contentUrl: null, completionRule: 'watched_share' },
    ...{ videoId, durationSeconds, completionPercent },
  }) as const;

export const scormRow = (
  storagePrefix: string,
  changes: Partial<Extract<NewPackageRow, { kind: 'scorm' }>> = {},
): NewPackageRow => ({
  id: randomUUID(),
  itemId: null,
  kind: 'scorm',
  title: 'Play the game',
  scormVersion: '1.2',
  launchHref: 'index.html',
  settings: { scormVersion: '1.2' },
  warnings: ['One thing'],
  totalBytes: 10,
  storagePrefix,
  files: [{ path: 'Index.html', pathKey: 'index.html', size: 10, contentType: 'text/html' }],
  ...changes,
});

/** One module with a page that shows a picture, and a lesson that plays a package. */
export function wholeCourse(storagePrefix: string) {
  const [pageId, pictureId, lesson, coverId] = Array.from({ length: 4 }, () => randomUUID());
  const picture = { contentType: 'image/png', bytes: Buffer.from('dots') } as const;
  const page = { doc: sampleBook([pictureId]), pictureIds: [pictureId] };
  const item = { description: null };
  return bareCourse({
    category: 'Safety',
    cover: { id: coverId, read: () => Promise.resolve(picture) },
    modules: [
      {
        title: 'First steps',
        items: [
          {
            ...{ ...item, id: randomUUID(), title: 'Read this' },
            content: { kind: 'page', contentUrl: null, completionRule: 'on_confirm', pageId },
          },
          {
            ...{ ...item, id: lesson, title: 'Play this' },
            content: { kind: 'scorm', contentUrl: null, completionRule: 'content_reports' },
          },
        ],
      },
      { title: 'Nothing yet', items: [] },
    ],
    pictures: [{ id: pictureId, read: () => Promise.resolve(picture) }],
    pages: [{ id: pageId, read: () => Promise.resolve(page) }],
    packages: [scormRow(storagePrefix, { itemId: lesson })],
    bytes: 18,
  });
}
