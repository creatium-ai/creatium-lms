import type { ItemContentInput, ItemPackage, SavedItem, SavedModule } from '@open-lms/contracts';
import type { CourseModules, ShownContent } from '../../../../_api/course-shape';
import { moduleName, NO_NAME, ownName } from '../../../../_api/module-name';

/** An item while the course is being put together. */
export interface DraftItem {
  optional?: boolean;
  hidden?: boolean;
  /** Tells it apart on the page: its id, or a made-up one until it is saved. */
  key: string;
  /** Null until it is saved. */
  id: string | null;
  title: string;
  description: string | null;
  content: ShownContent;
  /** Someone has opened it, so its type stays as it is. */
  started: boolean;
  /** Set while it is new and as it was picked from the library: a save has it copied from there. */
  libraryItemId?: string;
  /** The package it plays as it is stored. Left out when that is not known. */
  package?: ItemPackage | null;
}

export interface DraftModule {
  key: string;
  id: string | null;
  /** Empty while it has no name. */
  title: string;
  hidden?: boolean;
  items: readonly DraftItem[];
}

export type Draft = readonly DraftModule[];

const NEW = /^new-(\d+)$/;

/**
 * A key nothing had before, what was removed meanwhile included: a save that was not answered may
 * still know that one.
 */
export function nextKey(draft: Draft): string {
  const keys = draft.flatMap(({ key, items }) => [key, ...items.map((item) => item.key)]);
  const used = keys.map((key) => Number(NEW.exec(key)?.[1] ?? 0));
  return `new-${Math.max(Date.now(), ...used.map((last) => last + 1))}`;
}

export const emptyModule = (key: string): DraftModule => ({
  key,
  id: null,
  title: '',
  items: [],
});

/** What every new course starts with. */
export const FIRST_DRAFT: Draft = [emptyModule('new-1')];

/** Nothing was added, named or put in yet: only the empty module that is always there. */
export const isUntouched = (draft: Draft): boolean =>
  draft.length === 1 && draft.every(({ title, items }) => title === '' && items.length === 0);

export const isPackage = ({ kind }: ShownContent): boolean => kind === 'scorm' || kind === 'cmi5';

/** Whether it plays a file of this LMS, which has no address. */
export const isUploadedVideo = (
  content: ShownContent,
): content is Extract<ShownContent, { kind: 'video' }> =>
  content.kind === 'video' && content.url === null;

/** Whether only another upload can put it back once it is gone. A pick from the library can be made again. */
export const needsUpload = ({ content, libraryItemId }: DraftItem): boolean =>
  libraryItemId === undefined && (isPackage(content) || isUploadedVideo(content));

/** The page of a lesson that is written here, with a package in it or without. */
export const pageOf = (content: ShownContent): string | null =>
  'pageId' in content ? (content.pageId ?? null) : null;

/** Whether the course that is stored has this page, under this name. */
export const hasPage = (stored: DraftItem | undefined, item: DraftItem | undefined): boolean =>
  stored !== undefined &&
  item !== undefined &&
  stored.title === item.title &&
  pageOf(stored.content) === pageOf(item.content);

/** The saved modules, to change them. A course with nothing in it starts with an empty one. */
export function draftOf({ modules }: Pick<CourseModules, 'modules'>): Draft {
  if (modules.length === 0) {
    return FIRST_DRAFT;
  }
  return modules.map(({ id, title, hidden, items }) => ({
    key: id,
    id,
    title: ownName(title),
    ...(hidden && { hidden }),
    items: items.map((item) => ({ key: item.id, ...item })),
  }));
}

/** An uploaded file never changes: another one has another id. */
const partsOf = (content: ShownContent): object =>
  content.kind === 'file' ? { kind: content.kind, fileId: content.file.fileId } : content;

const textOf = (content: ShownContent): string =>
  JSON.stringify(Object.entries(partsOf(content)).sort(([a], [b]) => a.localeCompare(b)));

export const sameContent = (one: ShownContent, other: ShownContent): boolean =>
  textOf(one) === textOf(other);

/** Whether this is what is stored of what was sent. A tool without a link got its own start page. */
export const isStoredAs = (sent: ShownContent, stored: ShownContent): boolean =>
  sent.kind === 'lti' && (sent.url === '' || sent.choiceId !== undefined)
    ? stored.kind === 'lti' &&
      sameContent(
        { ...sent, url: sent.url || stored.url, choiceId: undefined },
        { ...stored, choiceId: undefined },
      )
    : sameContent(sent, stored);

/** Text as it is stored: a paste can bring line breaks and tabs, which are refused. */
export const oneLine = (text: string): string =>
  text
    .replace(/\s*\n\s*/g, ' ')
    .replace(/\p{Cc}+/gu, ' ')
    .trim();

/** A module's name as it is sent: every module needs one. */
export const nameOf = ({ title }: Pick<DraftModule, 'title'>): string => oneLine(title) || NO_NAME;

/** The place of a module, from 1. By its key, as a save makes every module anew. */
export const placeOf = (draft: Draft, { key }: Pick<DraftModule, 'key'>): number =>
  draft.findIndex((module) => module.key === key) + 1;

/** What a module of the draft is called where it is spoken of. */
export const calledIn = (draft: Draft, module: Pick<DraftModule, 'key' | 'title'>): string =>
  moduleName(module.title, placeOf(draft, module));

type Marked = Pick<DraftItem, 'optional' | 'hidden'>;

const sameMarks = (one: Marked, other: Marked): boolean =>
  Boolean(one.optional) === Boolean(other.optional) &&
  Boolean(one.hidden) === Boolean(other.hidden);

export const saysTheSame = (one: DraftItem, other: DraftItem | undefined): boolean =>
  one.title === other?.title &&
  sameMarks(one, other) &&
  one.description === other.description &&
  sameContent(one.content, other.content);

export const arrivedAs = (sent: DraftItem, stored: DraftItem | undefined): boolean =>
  stored !== undefined &&
  sent.title === stored.title &&
  sameMarks(sent, stored) &&
  sent.description === stored.description &&
  isStoredAs(sent.content, stored.content);

export const sameItem = (one: DraftItem, other: DraftItem | undefined): boolean =>
  one.key === other?.key && saysTheSame(one, other);

const sameModule = (one: DraftModule, other: DraftModule | undefined): boolean =>
  one.key === other?.key &&
  one.title === other.title &&
  sameMarks(one, other) &&
  one.items.length === other.items.length &&
  one.items.every((item, index) => sameItem(item, other.items[index]));

/** Whether nothing was changed. */
export const sameDraft = (one: Draft, other: Draft): boolean =>
  one.length === other.length && one.every((module, index) => sameModule(module, other[index]));

/**
 * Whether what is stored is what was sent, so that a save whose answer was lost is not done twice.
 * What was new when it was sent has an id only on one side.
 */
export const isWhatWasSent = (stored: Draft, sent: Draft): boolean =>
  stored.length === sent.length &&
  sent.every((module, index) => {
    const other = stored[index];
    return (
      other !== undefined &&
      nameOf(other) === nameOf(module) &&
      sameMarks(other, module) &&
      other.items.length === module.items.length &&
      module.items.every((item, at) => arrivedAs(item, other.items[at]))
    );
  });

const itemsById = (draft: Draft): ReadonlyMap<string, DraftItem> =>
  new Map(
    draft.flatMap(({ items }) => items.flatMap((item) => (item.id ? [[item.id, item]] : []))),
  );

/** The item as someone changed it. With other content it is no longer the one from the library. */
export function changedTo(
  was: DraftItem,
  now: Pick<DraftItem, 'optional' | 'title' | 'description' | 'content'>,
): DraftItem {
  const { libraryItemId, ...item } = was;
  const isCopy = libraryItemId !== undefined && sameContent(was.content, now.content);
  const { title, description, content } = now;
  return {
    ...item,
    ...(now.optional !== undefined && { optional: now.optional }),
    title,
    description,
    content,
    ...(isCopy ? { libraryItemId } : {}),
  };
}

type Whole = Extract<ShownContent, { kind: 'link' | 'page' | 'assignment' }>;
const isSentWhole = (content: ShownContent): content is Whole =>
  content.kind === 'link' || content.kind === 'page' || content.kind === 'assignment';

/** What an item opens as it is sent. An upload changes by another one: only its page is sent. */
function sentContent(content: ShownContent): ItemContentInput | undefined {
  if (isSentWhole(content)) {
    return content;
  }
  if (content.kind === 'file') {
    return { kind: 'file', fileId: content.file.fileId };
  }
  if (content.kind === 'scorm' && content.pageId) {
    return { kind: content.kind, pageId: content.pageId };
  }
  if (content.kind === 'lti') {
    const { url, ...tool } = content;
    return url === '' ? tool : content;
  }
  if (content.kind !== 'video') {
    return undefined;
  }
  const { file: _file, url, ...video } = content;
  // Without an address the file stays, and its length was read from it.
  return url === null
    ? { kind: 'video', completionPercent: content.completionPercent, durationSeconds: null }
    : { ...video, url };
}

/** Left out while they never were set, as the API keeps what it is not told. */
const marksOf = (now: Marked, was: Marked | undefined): Marked => ({
  ...((now.optional || was?.optional) && { optional: Boolean(now.optional) }),
  ...((now.hidden || was?.hidden) && { hidden: Boolean(now.hidden) }),
});

/** An item as it is sent. What it opens is left out when it did not change, or was uploaded. */
function savedItem(item: DraftItem, was: DraftItem | undefined): SavedItem {
  const isNewFile = item.id === null && isUploadedVideo(item.content);
  const content = isNewFile ? undefined : sentContent(item.content);
  const saved = {
    ...(item.id === null ? {} : { id: item.id }),
    title: item.title,
    description: item.description,
    ...marksOf(item, was),
  };
  if (item.id === null && item.libraryItemId) {
    return { ...saved, libraryItemId: item.libraryItemId };
  }
  const isSame = was !== undefined && sameContent(was.content, item.content);
  return content === undefined || isSame ? saved : { ...saved, content };
}

/** The draft as the API takes it. `was` is what the course had when the draft was started. */
export function savedOf(draft: Draft, was: Draft): SavedModule[] {
  const before = itemsById(was);
  return draft.map((module) => ({
    ...(module.id === null ? {} : { id: module.id }),
    title: nameOf(module),
    ...marksOf(
      module,
      was.find(({ id }) => id !== null && id === module.id),
    ),
    items: module.items.map((item) => savedItem(item, before.get(item.id ?? ''))),
  }));
}
