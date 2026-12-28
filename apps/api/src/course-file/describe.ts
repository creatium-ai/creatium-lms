import { type CaptionLanguage, type CoverPhoto } from '@open-lms/contracts';
import { type CourseContents, type PlayedPackage } from '@open-lms/db';
import { toLinkShown } from '../routes/link-shown.js';
import {
  type ContentInFile,
  type CourseFile,
  HEADER,
  type ItemContentInFile,
  WRAPPED_SCORM_VERSION,
  ORDER_VERSION,
} from './format.js';
import { captionsName, foldersOf, pagesOf, videoName } from './names.js';
import { type Identifiers } from './which-lesson.js';

type InFile = ContentInFile | ItemContentInFile;
type Row = CourseContents['course'] | CourseContents['items'][number];

/** The names that the lessons of one course have for what they play. */
interface Names {
  pages: ReadonlyMap<string, string>;
  folders: ReadonlyMap<string, string>;
  played: ReadonlyMap<string | null, PlayedPackage>;
  identifiers: Identifiers;
}

function packageContent(
  names: Names,
  kind: 'scorm' | 'cmi5',
  itemId: string | null,
  page?: string,
) {
  const played = names.played.get(itemId);
  const folder = played && names.folders.get(played.storagePrefix);
  if (!folder) {
    return null;
  }
  if (kind === 'cmi5') {
    return { kind, package: folder };
  }
  const identifier = played.manifestId ?? names.identifiers.get(itemId);
  const launch = played.launchHref ?? '';
  return {
    kind,
    package: folder,
    launch,
    ...(played.manifestId && { prerequisites: true as const }),
    ...(identifier && { identifier }),
    ...(page && { page }),
  };
}

/** What is at an address: the columns that say how it is opened and when it is done. */
function addressed(row: Row, url: string): InFile | null {
  switch (row.kind) {
    case 'link': {
      const completionRule = row.completionRule === 'on_open' ? 'on_open' : 'on_confirm';
      const shown = 'openIn' in row ? toLinkShown(row) : {};
      return { kind: 'link', url, completionRule, ...shown };
    }
    case 'video': {
      const { durationSeconds, completionPercent } = row;
      return {
        kind: 'video',
        url,
        durationSeconds,
        completionPercent: completionPercent as number,
      };
    }
    case 'coach':
    case 'roleplay':
      return { kind: row.kind, url, targetId: row.launchTargetId as string };
    default:
      return null;
  }
}

function contentOf(row: Row, itemId: string | null, names: Names): InFile | null {
  if (row.kind === 'lti') {
    return { kind: 'tool' };
  }
  if (row.kind === 'scorm' || row.kind === 'cmi5') {
    const page = 'pageId' in row && row.pageId ? names.pages.get(row.pageId) : undefined;
    return packageContent(names, row.kind, itemId, page);
  }
  if ('pageId' in row && row.pageId) {
    return { kind: 'page', page: names.pages.get(row.pageId) as string };
  }
  return row.contentUrl === null ? null : addressed(row, row.contentUrl);
}

function courseContent({ course, video }: CourseContents, names: Names): ContentInFile | null {
  if (video) {
    const captions = video.captions.map(({ language }) => ({
      language: language as CaptionLanguage,
      file: captionsName(language),
    }));
    const completionPercent = course.completionPercent as number;
    const { fileName: name, contentType } = video;
    return { kind: 'video-file', file: videoName(contentType), name, completionPercent, captions };
  }
  return contentOf(course, null, names) as ContentInFile | null;
}

function coverOf(course: CourseContents['course'], picture: string | undefined) {
  if (picture) {
    return { picture };
  }
  if (course.coverPhoto) {
    return { photo: course.coverPhoto as CoverPhoto };
  }
  return course.thumbnailUrl ? { address: course.thumbnailUrl } : null;
}

const required = <T>(content: T | null, itemId: string): T => {
  if (content === null) {
    throw new Error(`lesson ${itemId} has nothing to open`);
  }
  return content;
};

interface FoundOut {
  /** The name of its uploaded picture, when it has one. */
  cover?: string;
  identifiers?: Identifiers;
}

// Leave ordinary exports readable by earlier installations.
function versionOf({ played, items }: CourseContents) {
  if (played.some((one) => one.manifestId)) {
    return ORDER_VERSION;
  }
  const wrapped = items.some((item) => item.kind === 'scorm' && item.pageId);
  return wrapped ? WRAPPED_SCORM_VERSION : HEADER.version;
}

/** What `course.json` says. */
export function describe(
  contents: CourseContents,
  { cover, identifiers = new Map() }: FoundOut = {},
): CourseFile {
  const { course, modules, items, played, uploads } = contents;
  const names: Names = {
    pages: pagesOf(items),
    folders: foldersOf(uploads),
    played: new Map(played.map((one) => [one.itemId, one])),
    identifiers,
  };
  const lessonsIn = (moduleId: string) =>
    items
      .filter((item) => item.moduleId === moduleId)
      .map((item) => ({
        title: item.title,
        description: item.description,
        content: required(contentOf(item, item.id, names), item.id) as ItemContentInFile,
      }));
  return {
    ...HEADER,
    version: versionOf(contents),
    title: course.title,
    description: course.description,
    objectives: course.objectives,
    category: course.category,
    inOrder: course.inOrder,
    cover: coverOf(course, cover),
    content: course.hasModules ? null : courseContent(contents, names),
    modules: course.hasModules
      ? modules.map(({ id, title }) => ({ title, lessons: lessonsIn(id) }))
      : null,
  };
}
