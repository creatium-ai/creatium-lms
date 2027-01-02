import { type CaptionLanguage, type CoverPhoto } from '@open-lms/contracts';
import { type CourseContents, filesOfItem, type PlayedPackage } from '@open-lms/db';
import { toAssignment } from '../routes/assignment-values.js';
import { toDateInFile } from '../routes/session-shapes.js';
import { addressed, formOf, type InFile, type Row, sealedChoice } from './describe-row.js';
import { type ContentInFile, type CourseFile, type ItemContentInFile } from './format.js';
import { marked } from './marked.js';
import { pollInFile } from './poll-in-file.js';
import { headerOf, LAYOUT_VERSION } from './version.js';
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

/** A video, PDF, Word file or slide deck that someone uploaded. */
function uploaded(row: Row, names: Names): InFile | undefined {
  const ids = 'fileId' in row ? filesOfItem(row) : [];
  const [first, ...more] = ids
    .flatMap((id) => names.files.get(id) ?? [])
    .map(({ file, fileName: name }) => ({ file, name }));
  if (first) {
    return { kind: 'file', ...first, ...(more.length > 0 && { more }) };
  }
  const video = names.videos.get(row.videoId ?? '');
  return video && uploadedVideo(row, video);
}

/** The name of the page that is written in a lesson. */
const pageOf = (row: Row, { pages }: Names): string | undefined =>
  'pageId' in row && row.pageId ? pages.get(row.pageId) : undefined;

/** What is uploaded, asked for in a form, or at an address. */
const openedOf = (row: Row, names: Names): InFile | null =>
  uploaded(row, names) ?? (row.contentUrl === null ? formOf(row) : addressed(row, row.contentUrl));

/** What an author wrote for learners to answer: a poll or an assignment. */
function askedIn(row: Row): InFile | null {
  if ('poll' in row && row.poll) {
    return pollInFile(row.poll);
  }
  return row.kind === 'assignment' && 'instructions' in row ? toAssignment(row) : null;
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
  const asked = askedIn(row);
  if (asked) {
    return asked;
  }
  const page = pageOf(row, names);
  if (row.kind === 'scorm' || row.kind === 'cmi5') {
    return packageContent(names, row.kind, itemId, page);
  }
  return page ? { kind: 'page', page } : openedOf(row, names);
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

/** The usual layout is not said, so that an older LMS still takes the file. */
const layoutIn = ({ hasModules, outlineLayout }: CourseContents['course']) =>
  hasModules && outlineLayout !== 'modules' ? { version: LAYOUT_VERSION, outlineLayout } : {};

/** What `course.json` says. */
export function describe(
  contents: CourseContents,
  { cover, toolKey, identifiers = new Map() }: FoundOut = {},
): CourseFile {
  const { course, modules, items } = contents;
  const { title, description, objectives, category, inOrder } = course;
  const names = namesOf(contents, { toolKey, identifiers });
  const inModule = (moduleId: string) => items.filter((item) => item.moduleId === moduleId);
  const numbered = {
    lessons: modules.flatMap(({ id }) => inModule(id).map((item) => item.id)),
    modules: modules.map(({ id }) => id),
  };
  const lessonsIn = (moduleId: string) =>
    inModule(moduleId).map((item) => ({
      ...marked(item, numbered),
      description: item.description,
      content: required(contentOf(item, item.id, names), item.id) as ItemContentInFile,
    }));
  const inModules = course.hasModules
    ? modules.map((module) => ({ ...marked(module, numbered), lessons: lessonsIn(module.id) }))
    : null;
  const content = course.hasModules
    ? null
    : (contentOf(course, null, names) as ContentInFile | null);
  return {
    ...headerOf(inModules, content),
    ...{ title, description, objectives, category, inOrder },
    ...layoutIn(course),
    cover: coverOf(course, cover),
    content,
    modules: inModules,
  };
}
