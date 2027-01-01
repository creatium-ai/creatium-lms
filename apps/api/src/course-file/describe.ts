import { type CaptionLanguage, type CoverPhoto } from '@open-lms/contracts';
import { type CourseContents, type Opening, type PlayedPackage } from '@open-lms/db';
import { seal } from '../lti/sealing.js';
import { shownOpening } from '../routes/lesson-opening.js';
import { toCollection, withShownFields } from '../routes/collection-values.js';
import { toLinkShown } from '../routes/link-shown.js';
import { toDateInFile } from '../routes/session-shapes.js';
import { type ContentInFile, type CourseFile, type ItemContentInFile } from './format.js';
import { headerOf } from './version.js';
import {
  foldersOf,
  type NamedFile,
  namedFiles,
  type NamedVideo,
  namedVideos,
  pagesOf,
} from './names.js';
import { describeQuestions, type QuestionsById } from './questions.js';
import { type Identifiers } from './which-lesson.js';

type InFile = ContentInFile | ItemContentInFile;
type Row = CourseContents['course'] | CourseContents['items'][number];

/** The names that the lessons of one course have for what they play. */
interface Names {
  toolKey?: Buffer;
  pages: ReadonlyMap<string, string>;
  folders: ReadonlyMap<string, string>;
  played: ReadonlyMap<string | null, PlayedPackage>;
  /** By the id of the video. */
  videos: ReadonlyMap<string, NamedVideo>;
  /** By the id of the file. */
  files: ReadonlyMap<string, NamedFile>;
  questions: QuestionsById;
  identifiers: Identifiers;
  dates: CourseContents['sessionDates'];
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

function uploadedVideo({ completionPercent }: Row, video: NamedVideo): InFile {
  return {
    ...{ kind: 'video-file', file: video.file, name: video.fileName },
    completionPercent: completionPercent as number,
    captions: video.captions.map(({ language, file }) => ({
      language: language as CaptionLanguage,
      file,
    })),
  };
}

/** The form of a collection. What people added to it stays here. */
function formOf(row: Row): InFile | null {
  const form = 'collection' in row ? toCollection(row.collection) : null;
  return form && withShownFields(form);
}

/** A video, PDF, Word file or slide deck that someone uploaded. */
function uploaded(row: Row, names: Names): InFile | undefined {
  const file = 'fileId' in row ? names.files.get(row.fileId ?? '') : undefined;
  if (file) {
    return { kind: 'file', file: file.file, name: file.fileName };
  }
  const video = names.videos.get(row.videoId ?? '');
  return video && uploadedVideo(row, video);
}

/** The name of the page that is written in a lesson. */
const pageOf = (row: Row, { pages }: Names): string | undefined =>
  'pageId' in row && row.pageId ? pages.get(row.pageId) : undefined;

function sealedChoice(row: Row, key?: Buffer) {
  if (!key || !row.ltiParams) {
    return undefined;
  }
  // During upgrades an older server can change just the tool or address.
  const saved = JSON.parse(row.ltiParams) as { toolId: string; url: string };
  if (saved.toolId !== row.ltiToolId || saved.url !== row.contentUrl) {
    return undefined;
  }
  return seal(row.ltiParams, 'choice:' + row.organisationId, key);
}

function contentOf(row: Row, itemId: string | null, names: Names): InFile | null {
  if (row.kind === 'lti') {
    const choice = sealedChoice(row, names.toolKey);
    return { kind: 'tool', ...(choice && { choice }) };
  }
  if (row.kind === 'session') {
    const dates = names.dates.filter((date) => date.itemId === itemId);
    return { kind: 'session', dates: dates.map(toDateInFile) };
  }
  if ('questionSet' in row && row.questionSet) {
    return describeQuestions(row.questionSet, names.questions);
  }
  const page = pageOf(row, names);
  if (row.kind === 'scorm' || row.kind === 'cmi5') {
    return packageContent(names, row.kind, itemId, page);
  }
  if (page) {
    return { kind: 'page', page };
  }
  const upload = uploaded(row, names);
  if (upload) {
    return upload;
  }
  return row.contentUrl === null ? formOf(row) : addressed(row, row.contentUrl);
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
  toolKey?: Buffer;
  /** The name of its uploaded picture, when it has one. */
  cover?: string;
  identifiers?: Identifiers;
}

type Marked = { title: string; optional?: boolean; hidden?: boolean };

const marked = ({ title, optional, hidden, ...opening }: Marked & Partial<Opening>) => ({
  title,
  ...(optional && { optional }),
  ...(hidden && { hidden }),
  ...shownOpening(opening),
});

function namesOf(
  { items, played, uploads, videos, lessonFiles, questions, sessionDates }: CourseContents,
  { toolKey, identifiers }: Pick<Names, 'toolKey' | 'identifiers'>,
): Names {
  return {
    toolKey,
    pages: pagesOf(items),
    folders: foldersOf(uploads),
    played: new Map(played.map((one) => [one.itemId, one])),
    videos: new Map(namedVideos(videos).map((video) => [video.id, video])),
    files: new Map(namedFiles(lessonFiles).map((file) => [file.id, file])),
    questions: new Map(questions.map((question) => [question.id, question])),
    identifiers,
    dates: sessionDates,
  };
}

/** What `course.json` says. */
export function describe(
  contents: CourseContents,
  { cover, toolKey, identifiers = new Map() }: FoundOut = {},
): CourseFile {
  const { course, modules, items } = contents;
  const { title, description, objectives, category, inOrder } = course;
  const names = namesOf(contents, { toolKey, identifiers });
  const lessonsIn = (moduleId: string) =>
    items
      .filter((item) => item.moduleId === moduleId)
      .map((item) => ({
        ...marked(item),
        description: item.description,
        content: required(contentOf(item, item.id, names), item.id) as ItemContentInFile,
      }));
  const inModules = course.hasModules
    ? modules.map((module) => ({ ...marked(module), lessons: lessonsIn(module.id) }))
    : null;
  const content = course.hasModules
    ? null
    : (contentOf(course, null, names) as ContentInFile | null);
  return {
    ...headerOf(inModules, content),
    ...{ title, description, objectives, category, inOrder },
    cover: coverOf(course, cover),
    content,
    modules: inModules,
  };
}
