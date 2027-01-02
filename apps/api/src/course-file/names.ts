import {
  type CourseContents,
  type FileOfLesson,
  type FileOfVideo,
  type StoredFiles,
} from '@open-lms/db';

const PICTURE_ENDS = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png' } as const;
export type PictureType = keyof typeof PICTURE_ENDS;
const VIDEO_ENDS = { 'video/mp4': 'mp4', 'video/webm': 'webm' } as const;

/** At most 240 bytes in UTF-8: a name on a disk has room for 255. */
const MAX_NAME = 60;
/** What no name may have on some system: signs of a path, and what cannot be seen. */
const NOT_IN_NAMES = /[<>:"/\\|?*\p{C}]+/gu;

/** The name of the file itself, after the course. */
export function fileNameOf(title: string): string {
  const words = title.replace(NOT_IN_NAMES, ' ').replace(/\s+/g, ' ');
  const name = [...words.replace(/^[ .]+/, '')].slice(0, MAX_NAME).join('');
  return `${name.replace(/[ .]+$/, '') || 'course'}.zip`;
}

export const pageName = (number: number) => `pages/${number}.json`;
export const pictureName = (number: number, type: PictureType) =>
  `pictures/${number}.${PICTURE_ENDS[type]}`;
export const packageFolder = (number: number) => `packages/${number}`;

export const videoName = (number: number, type: FileOfVideo['contentType']) =>
  `videos/${number}.${VIDEO_ENDS[type]}`;

/** Each uploaded video and its captions, with the names they have in the file. */
export const namedVideos = (videos: readonly FileOfVideo[]) =>
  videos.map((video, at) => ({
    ...video,
    file: videoName(at + 1, video.contentType),
    captions: video.captions.map((one) => ({
      ...one,
      file: `videos/${at + 1}.${one.language}.vtt`,
    })),
  }));
export type NamedVideo = ReturnType<typeof namedVideos>[number];

const FILE_ENDS = {
  'application/pdf': 'pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
} as const satisfies Record<FileOfLesson['contentType'], string>;

export const lessonFileName = (number: number, type: FileOfLesson['contentType']) =>
  `files/${number}.${FILE_ENDS[type]}`;

/** Each PDF, Word file and slide deck, with the name it has in the file. */
export const namedFiles = (files: readonly FileOfLesson[]) =>
  files.map((one, at) => ({ ...one, file: lessonFileName(at + 1, one.contentType) }));
export type NamedFile = ReturnType<typeof namedFiles>[number];

/** The type of a picture by its name in the file, which its bytes must bear out. */
export const pictureTypeOf = (name: string): PictureType =>
  (Object.keys(PICTURE_ENDS) as PictureType[]).find((type) =>
    name.endsWith(`.${PICTURE_ENDS[type]}`),
  ) ?? 'image/png';

/** The folder in the file for the files of each upload, by where they are stored. */
export const foldersOf = (uploads: readonly StoredFiles[]): ReadonlyMap<string, string> =>
  new Map(uploads.map(({ storagePrefix }, at) => [storagePrefix, packageFolder(at + 1)]));

/** The name in the file of each page, by its id, in the order of the lessons. */
export const pagesOf = (items: CourseContents['items']): ReadonlyMap<string, string> =>
  new Map(items.flatMap(({ pageId }) => pageId ?? []).map((id, at) => [id, pageName(at + 1)]));
