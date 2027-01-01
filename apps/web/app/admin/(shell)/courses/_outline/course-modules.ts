import type { Course, ShownContent, ShownKind } from '../../../../_api/course-shape';
import { authorFilePath, fileShownOf, type FileShown } from '../../../../_api/lesson-file';
import type { LinkShown } from '../../../../_api/link-activity';
import { isPackageKind } from '../../../../_api/package-kind';
import type { DraftOpening } from '../_modules/opening';
import { kindLabel } from '../_copy/courses';
import { packageLabel, type PackageShown } from '../_copy/kinds';
import { completionOf, ON_OPEN, readableTime } from '../_course/facts';

export interface CurriculumItem extends PackageShown {
  optional?: boolean;
  hidden?: boolean;
  opens?: DraftOpening;
  key: string;
  kind: ShownKind;
  /** What a link is, when it is more than a page. */
  activity?: LinkShown['activity'];
  /** The outside tool it opens, which can be an add-on with a name of its own. */
  toolId?: string;
  /** What a file is. */
  fileType?: FileShown['fileType'];
  /** How many files it has, when it is more than one. */
  fileCount?: FileShown['fileCount'];
  /** What it is called: its title, or where it has none its file or its address without the scheme. */
  name: string;
  description?: string;
  /** What is written before it. */
  textAbove?: string;
  /** Its length when it has one, and when it is done. */
  about: string;
  /** Set when it can be opened from here. */
  href?: string;
  /** Preview only a link explicitly configured for inline playback. */
  preview?: boolean;
}

export interface CurriculumModule {
  key: string;
  /** Null for the one part of a course that is not divided, empty for a module without a name. */
  title: string | null;
  hidden?: boolean;
  opens?: DraftOpening;
  /** What is written after its last lesson. */
  textBelow?: string;
  items: readonly CurriculumItem[];
}

const WEB = /^https?:\/\//i;

function lengthOf(content: ShownContent): string {
  if (content.kind !== 'video') {
    return '';
  }
  const { durationSeconds } = content;
  return durationSeconds === null ? 'Length not given yet. ' : `${readableTime(durationSeconds)}. `;
}

// The API tells no more of a package than its type, and there are no words for a newer type.
const ON_REPORT = 'Done when the content reports that the learner has finished';
const UNKNOWN = 'Something this page has no details for';

// A tool's address only works when the LMS opens it for a learner, so it is not a link here.
const canFollow = (kind: ShownKind, url: string): boolean => kind !== 'lti' && WEB.test(url);

/** What a package is, when its kind does not say it. */
const packageShown = (content: ShownContent): PackageShown =>
  content.kind === 'scorm'
    ? {
        ...(content.untracked && { untracked: true }),
        ...(content.format && { format: content.format }),
      }
    : {};

/** What a course's own name already says is left to its file, its address or its type. */
function nameOf(content: ShownContent): string {
  if ((content.kind === 'video' || content.kind === 'file') && content.file) {
    return content.file.fileName;
  }
  return 'url' in content && content.url !== null
    ? content.url.replace(WEB, '').replace(/\/$/, '')
    : (packageLabel(packageShown(content)) ?? kindLabel(content.kind));
}

type Facts = Pick<
  CurriculumItem,
  'kind' | 'activity' | keyof PackageShown | 'toolId' | 'about' | 'href' | 'preview'
> &
  FileShown;

/** What only a link has: what it is, when it is more than a page, and whether it shows here. */
const linkFacts = (content: ShownContent): Pick<Facts, 'activity' | 'preview'> =>
  content.kind === 'link'
    ? {
        ...(content.activity ? { activity: content.activity } : {}),
        ...(content.openIn === 'frame' ? { preview: true } : {}),
      }
    : {};

const HERE = ['page', 'session', 'questions', 'collection', 'assignment', 'poll'] as const;
/** Written or filled in here, so only when it is done is worth saying. */
const isHere = (
  content: ShownContent,
): content is Extract<ShownContent, { kind: (typeof HERE)[number] }> =>
  HERE.some((kind) => kind === content.kind);

function fileFacts(content: Extract<ShownContent, { kind: 'file' }>): Facts {
  // Several files have no one address: each opens from the dialog with all of them.
  const href = content.more?.length ? undefined : authorFilePath(content.file.fileId);
  const about = completionOf(content);
  return { kind: content.kind, ...fileShownOf(content), about, ...(href && { href }) };
}

function factsOf(content: ShownContent): Facts {
  const { kind } = content;
  if (isHere(content)) {
    return { kind, about: completionOf(content) };
  }
  if (content.kind === 'file') {
    return fileFacts(content);
  }
  if (content.kind === 'scorm') {
    const shown = packageShown(content);
    return { kind, ...shown, about: shown.untracked ? ON_OPEN : ON_REPORT };
  }
  if (!('url' in content)) {
    return { kind, about: isPackageKind(kind) ? ON_REPORT : UNKNOWN };
  }
  const about = lengthOf(content) + completionOf(content);
  // An uploaded video has a file instead of an address, and is not opened from here.
  return {
    kind,
    ...(content.kind === 'lti' && { toolId: content.toolId }),
    ...linkFacts(content),
    about,
    ...(content.url !== null && canFollow(kind, content.url) ? { href: content.url } : {}),
  };
}

/** What a course that was never divided is made of: the one thing it opens. */
export function curriculumOf({ content }: Pick<Course, 'content'>): CurriculumModule[] {
  if (content === null) {
    return [];
  }
  const item = { key: 'content', name: nameOf(content), ...factsOf(content) };
  return [{ key: 'course', title: null, items: [item] }];
}

interface Module {
  /** Its id, or what stands for it until it is saved. */
  key: string;
  title: string;
  hidden?: boolean;
  opens?: DraftOpening;
  textBelow?: string | null;
  items: readonly {
    key: string;
    title: string;
    description: string | null;
    textAbove?: string | null;
    optional?: boolean;
    hidden?: boolean;
    opens?: DraftOpening;
    content: ShownContent;
  }[];
}

/** What a course of modules is made of, saved or still being made. */
export const curriculumOfModules = (modules: readonly Module[]): CurriculumModule[] =>
  modules.map(({ key, title, hidden: isHidden, opens: first, textBelow, items }) => ({
    key,
    title,
    ...(isHidden && { hidden: true }),
    ...(first && { opens: first }),
    ...(textBelow && { textBelow }),
    items: items.map((item) => ({
      key: item.key,
      ...(item.optional && { optional: true }),
      ...(item.hidden && { hidden: true }),
      ...(item.opens && { opens: item.opens }),
      name: item.title,
      ...(item.description ? { description: item.description } : {}),
      ...(item.textAbove ? { textAbove: item.textAbove } : {}),
      ...factsOf(item.content),
    })),
  }));
