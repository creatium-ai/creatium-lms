// The modules of a course in the mock API: read, save and upload into, with the real one's rules.
import { randomUUID } from 'node:crypto';
import {
  PublishCourseBody,
  SaveModulesBody,
  shownModules,
  type Course,
  type CourseContent,
  type CourseItem,
  type CourseModule,
  type CourseModules,
  type SavedItem,
  type SavedModule,
} from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { withFile } from './lesson-files.ts';
import { libraryContent } from './library.ts';
import { publishedMeanwhile } from './published-meanwhile.ts';
import { hasTool, toolsAreOff, withAddress } from './lti-tools.ts';
import { seedModules } from './modules-data.ts';
import { opensForOf, peopleRefusal } from './opens-for.ts';
import { withPackages } from './packages-played.ts';
import { findRemoved, rememberRemoved, takeRemoved } from './removed-items.ts';

interface Divided {
  revision: number;
  modules: CourseModule[];
}
type Uploaded = Extract<CourseContent, { kind: 'scorm' | 'cmi5' | 'video' }>;
/** Where a file goes: a new item of a module, or a new version for an item. */
export interface Place {
  kind: 'modules' | 'items';
  id: string;
}

const states = new Map<string, Map<string, Divided>>();

function dividedFor(token: string): Map<string, Divided> {
  const known = states.get(token);
  if (known) {
    return known;
  }
  const fresh = new Map(
    Object.entries(seedModules()).map(([id, modules]) => [id, { revision: 1, modules }]),
  );
  states.set(token, fresh);
  return fresh;
}

const itemsOf = (modules: readonly CourseModule[]): CourseItem[] =>
  modules.flatMap(({ items }) => items);
const opens = (content: CourseContent | null): boolean =>
  content !== null && (content.kind !== 'video' || content.durationSeconds !== null);

type Video = Extract<CourseContent, { kind: 'video' }>;

/** The API always says whether a video is a file. One sent without an address keeps its file. */
function storedVideo(content: Video, before: Course['content']): CourseContent {
  if (content.url === undefined && before?.kind === 'video') {
    return { ...before, completionPercent: content.completionPercent };
  }
  // A copy of an uploaded video from the library has its file already.
  const file = content.url === null && 'file' in content ? content.file : null;
  return { ...content, file };
}

type Collection = Extract<CourseContent, { kind: 'collection' }>;

/** How groups do it stays when a save does not say it, and null makes it for everybody again. */
function storedCollection(
  { groups, ...form }: Omit<Collection, 'groups'> & { groups?: Collection['groups'] | null },
  before: Course['content'],
): CourseContent {
  const was = before?.kind === 'collection' ? before.groups : undefined;
  const kept = groups === undefined ? was : groups;
  return kept ? { ...form, groups: kept } : form;
}

export function stored(
  content: Course['content'] | undefined,
  before: Course['content'] = null,
): Course['content'] {
  if (content?.kind === 'lti') {
    return withAddress(content);
  }
  if (content?.kind === 'collection') {
    return storedCollection(content, before);
  }
  return content?.kind === 'video' ? storedVideo(content, before) : (content ?? null);
}

/** An uploaded video belongs to a whole course, so that one is never divided. */
const canDivide = ({ content }: Course): boolean =>
  content?.kind !== 'video' || content.file === null;

export const isDivided = (token: string, id: string): boolean => dividedFor(token).has(id);

const fileOf = (content: CourseContent | null | undefined): string | undefined =>
  content?.kind === 'video' ? content.file?.videoId : undefined;

/** The ids of the courses that have the file of this video in one of their modules. */
export const coursesPlaying = (token: string, content: Course['content']): string[] =>
  [...dividedFor(token)]
    .filter(([, { modules }]) =>
      itemsOf(modules).some((item) => fileOf(item.content) === fileOf(content)),
    )
    .map(([id]) => id);

/** Something to open, and each video with its length. */
export function canOpen(token: string, { id, content }: Course): boolean {
  const divided = dividedFor(token).get(id);
  const contents = divided ? itemsOf(divided.modules).map((item) => item.content) : [content];
  return contents.length > 0 && contents.every(opens);
}

/** Puts the counts on a course that is made of modules, where the list and its page read them. */
export function counted(token: string, course: Course): Course {
  const divided = dividedFor(token).get(course.id);
  if (!divided) {
    return course;
  }
  const { modules } = divided;
  const moduleCounts = {
    modules: modules.length,
    items: itemsOf(modules).filter((item) => !item.optional).length,
  };
  return { ...course, content: null, moduleCounts, inOrder: course.inOrder ?? false };
}

/** A course that was never divided is one module with one item, and both have the course's id. */
function whole(course: Course, started: boolean): CourseModules {
  const { id, title, content } = course;
  const items = content === null ? [] : [{ id, title, description: null, content, started }];
  const modules = items.length === 0 ? [] : [{ id, title: null, items }];
  return { courseId: id, revision: 0, canChange: canDivide(course) && !started, modules };
}

export function readModules(token: string, course: Course, started: boolean): CourseModules {
  const divided = dividedFor(token).get(course.id);
  const now = divided
    ? { courseId: course.id, canChange: true, ...structuredClone(divided) }
    : whole(course, started);
  return withPackages(token, now);
}

const wordsOf = ({ title = '', description = null }: SavedItem) => ({ title, description });

/** What an item is sent with: its own content, or that of the library item it names. */
function sentContent(token: string, saved: SavedItem): CourseContent | undefined {
  const { content, libraryItemId } = saved;
  return libraryItemId ? libraryContent(token, libraryItemId) : withFile(token, content);
}

/** Where the first item is that the library does not have. */
function notInLibrary(token: string, sent: readonly SavedModule[]): string | undefined {
  const paths = sent.flatMap(({ items }, at) =>
    items.flatMap(({ libraryItemId: id }, place) =>
      id && !libraryContent(token, id) ? [`modules.${at}.items.${place}.libraryItemId`] : [],
    ),
  );
  return paths[0];
}

/** Where the first file is that this company does not have. */
function goneFile(token: string, sent: readonly SavedModule[]): string | undefined {
  const paths = sent.flatMap(({ items }, at) =>
    items.flatMap(({ content }, place) =>
      content?.kind === 'file' && !withFile(token, content)
        ? [`modules.${at}.items.${place}.content.fileId`]
        : [],
    ),
  );
  return paths[0];
}

/** Where the first video is that came without an address and has no file to keep. */
function withoutAddress(now: CourseModules, sent: readonly SavedModule[]): string | undefined {
  const before = itemsOf(now.modules);
  const paths = sent.flatMap(({ items }, at) =>
    items.flatMap(({ id, content }, place) => {
      const needsOne = content?.kind === 'video' && content.url === undefined;
      const known = before.find((item) => item.id === id);
      return needsOne && !fileOf(known?.content)
        ? [`body.modules.${at}.items.${place}.content.url`]
        : [];
    }),
  );
  return paths[0];
}

/** Where the first lesson is that is sent with a tool, or with one that `isWanted`. */
const toolAt = (
  sent: readonly SavedModule[],
  isWanted: (toolId: string) => boolean = () => true,
): string | undefined =>
  sent.flatMap(({ items }, at) =>
    items.flatMap(({ content }, place) =>
      content?.kind === 'lti' && isWanted(content.toolId)
        ? [`modules.${at}.items.${place}.content.toolId`]
        : [],
    ),
  )[0];

/** Why a tool among the lessons cannot be opened. */
function toolRefusal(token: string, sent: readonly SavedModule[]): Answer | null {
  const whileOff = toolsAreOff(token) ? toolAt(sent) : undefined;
  if (whileOff) {
    return failure('lti_unavailable', [{ path: whileOff, message: 'mock: tools are off' }]);
  }
  const gone = toolAt(sent, (toolId) => !hasTool(token, toolId));
  return gone
    ? failure('validation_failed', [{ path: gone, message: 'mock: no such tool' }])
    : null;
}

/** Why what the lessons open cannot be saved, or null. */
function contentRefusal(
  token: string,
  now: CourseModules,
  sent: readonly SavedModule[],
): Answer | null {
  const path = notInLibrary(token, sent);
  if (path) {
    return failure('library_item_unavailable', [{ path, message: 'mock: not offered' }]);
  }
  const gone = goneFile(token, sent);
  if (gone) {
    return failure('not_found', [{ path: gone, message: 'mock: no such file' }]);
  }
  const noAddress = withoutAddress(now, sent);
  return noAddress
    ? failure('validation_failed', [{ path: noAddress, message: 'mock: no address' }])
    : toolRefusal(token, sent);
}

/** What was sent, or what is there when nothing was. Null takes it away. */
const openingOf = (saved: Pick<SavedItem, 'opens'>, known?: Pick<CourseItem, 'opens'>) =>
  (saved.opens === undefined ? known?.opens : saved.opens) ?? undefined;

/** Not sent is unchanged, and null is none. */
const textOf = (sent?: string | null, known?: string): string | undefined =>
  sent === undefined ? known : (sent ?? undefined);

const markOf = (token: string, saved: SavedItem, known?: CourseItem) => ({
  optional: saved.optional ?? known?.optional,
  hidden: saved.hidden ?? known?.hidden,
  opens: openingOf(saved, known),
  opensFor: opensForOf(token, saved.opensFor, known?.opensFor),
  textAbove: textOf(saved.textAbove, known?.textAbove),
});

/** The item as it is stored after a save. Null for an id the course does not have. */
function storedItem(
  token: string,
  before: readonly CourseItem[],
  saved: SavedItem,
): CourseItem | null {
  const { id } = saved;
  const known = before.find((item) => item.id === id);
  const content = stored(sentContent(token, saved), known?.content) ?? known?.content;
  return content && (id === undefined || known)
    ? {
        id: id ?? randomUUID(),
        ...wordsOf(saved),
        ...markOf(token, saved, known),
        content,
        started: known?.started ?? false,
      }
    : null;
}

/** The modules as they are stored after a save. Null when one of the ids is not the course's. */
function storedModules(
  token: string,
  now: CourseModules,
  sent: readonly SavedModule[],
): CourseModule[] | null {
  const before = itemsOf(now.modules);
  const isKnown = ({ id }: SavedModule) =>
    id === undefined || now.modules.some((known) => known.id === id);
  const modules = sent.map((module) => {
    const items = module.items.map((item) => storedItem(token, before, item));
    const known = now.modules.find(({ id }) => id === module.id);
    const hidden = module.hidden ?? known?.hidden;
    const opens = openingOf(module, known);
    const opensFor = opensForOf(token, module.opensFor, known?.opensFor);
    const textBelow = textOf(module.textBelow, known?.textBelow);
    const marks = { hidden, opens, opensFor, textBelow };
    return { id: module.id ?? randomUUID(), title: module.title, ...marks, items };
  });
  const isWhole = modules.every(({ items }) => !items.includes(null));
  return isWhole && sent.every(isKnown)
    ? modules.map((module) => ({ ...module, items: module.items.filter((item) => item !== null) }))
    : null;
}

/** People have opened an item, so it stays what it is; and a published course stays one to open. */
function isRefused(course: Course, now: CourseModules, next: readonly CourseModule[]): boolean {
  const after = itemsOf(next);
  const kindChanged = itemsOf(now.modules).some(({ id, started, content }) => {
    const kept = after.find((item) => item.id === id);
    return started && kept !== undefined && kept.content.kind !== content.kind;
  });
  const isOpen = after.length > 0 && after.every(({ content }) => opens(content));
  return !now.canChange || kindChanged || (course.published && !isOpen);
}

/** Learners of a published course see a lesson, and one that they see is required. */
function shownRefusal(course: Course, next: readonly CourseModule[]): Answer | null {
  const lessons = itemsOf(shownModules(next));
  if (course.published && lessons.length === 0 && itemsOf(next).length > 0) {
    return failure('conflict', [{ path: 'hidden', message: 'Show a lesson.' }]);
  }
  return lessons.length > 0 && lessons.every((lesson) => lesson.optional)
    ? failure('conflict', [{ path: 'modules', message: 'Keep one required lesson.' }])
    : null;
}

export function saveModules(
  token: string,
  course: Course,
  started: boolean,
  given: unknown,
): Answer {
  const bad = failure('validation_failed', [{ path: 'body.modules', message: 'mock: bad' }]);
  const read = SaveModulesBody.safeParse(given);
  if (!read.success) {
    return bad;
  }
  const now = readModules(token, course, started);
  // First of all: an item someone else removed is not a mistake in what was sent.
  if (read.data.revision !== now.revision) {
    return failure('modules_changed');
  }
  if (read.data.wasPublished === false && course.published) {
    return publishedMeanwhile();
  }
  const { modules } = read.data;
  const refused = peopleRefusal(token, modules) ?? contentRefusal(token, now, modules);
  if (refused) {
    return refused;
  }
  const next = storedModules(token, now, modules);
  if (next === null) {
    return bad;
  }
  const unseen = shownRefusal(course, next);
  if (unseen) {
    return unseen;
  }
  return isRefused(course, now, next)
    ? failure('conflict')
    : keepModules(token, course, { revision: now.revision + 1, modules: next });
}

/** Refuses to publish other modules than the ones that were seen. */
export function publishedUnseen(token: string, course: Course, given: unknown): Answer | null {
  const { data } = PublishCourseBody.safeParse(given ?? {});
  const { revision } = readModules(token, course, false);
  const isUnseen = data?.revision !== undefined && data.revision !== revision;
  return isUnseen ? failure('modules_changed') : null;
}

export function keepModules(token: string, course: Course, divided: Divided): Answer {
  const kept = new Set(itemsOf(divided.modules).map(({ id }) => id));
  const before = itemsOf(dividedFor(token).get(course.id)?.modules ?? []);
  const gone = before.filter(({ id }) => !kept.has(id));
  rememberRemoved(token, course.id, gone);
  dividedFor(token).set(course.id, divided);
  course.updatedAt = new Date().toISOString();
  return { status: 200, body: readModules(token, course, false) };
}

/** Puts a removed item at the end of the last module, made when there is none. */
export function restoreItem(
  token: string,
  course: Course,
  asked: { id?: string; seen: string | null; wasPublished: boolean },
): Answer {
  const { revision, modules } = readModules(token, course, false);
  const removed = findRemoved(token, course.id, asked);
  if (!removed) {
    return failure('not_found');
  }
  if (!removed.isSeen) {
    return failure('conflict', [{ path: 'query.removal', message: 'not its latest removal' }]);
  }
  if (course.published && !asked.wasPublished) {
    return failure('conflict', [{ path: 'query.wasPublished', message: 'confirm publication' }]);
  }
  const { item } = removed;
  const { id, title, content } = item;
  if (course.published && content.kind === 'lti' && !hasTool(token, content.toolId)) {
    return failure('item_not_openable', [{ path: id, message: title }]);
  }
  takeRemoved(token, course.id, id);
  const last = modules.pop() ?? { id: randomUUID(), title: course.title, items: [] };
  const next = [...modules, { ...last, items: [...last.items, item] }];
  return keepModules(token, course, { revision: revision + 1, modules: next });
}

/** Another admin adds a module behind the page's back. */
export function addModuleBehind(token: string, course: Course, title: string): void {
  const { revision, modules } = readModules(token, course, false);
  const added = { id: randomUUID(), title, items: [] };
  keepModules(token, course, { revision: revision + 1, modules: [...modules, added] });
}

/** What an item plays now. Nothing for a place in a module, which gets a new one. */
export const contentAt = (token: string, { id }: Course, place: Place): CourseContent | undefined =>
  itemsOf(dividedFor(token).get(id)?.modules ?? []).find((item) => item.id === place.id)?.content;

/** Whether a file can go to a place: the refusal when not, else null. */
export function placeRefusal(
  token: string,
  course: Course,
  place: Place,
  kind: string,
): 'not_found' | 'conflict' | null {
  const modules = dividedFor(token).get(course.id)?.modules ?? [];
  if (place.kind === 'modules') {
    return modules.some(({ id }) => id === place.id) ? null : 'not_found';
  }
  const item = itemsOf(modules).find(({ id }) => id === place.id);
  if (!item) {
    return 'not_found';
  }
  return item.started && item.content.kind !== kind ? 'conflict' : null;
}

/** Puts an uploaded package or video in its place, and says which item plays it. */
export function putPackage(
  token: string,
  course: Course,
  place: Place,
  uploaded: { content: Uploaded; title: string },
): { itemId: string; course: CourseModules } {
  const { revision, modules } = readModules(token, course, false);
  const { content, title } = uploaded;
  const added: CourseItem = { id: randomUUID(), title, description: null, content, started: false };
  let itemId = place.id;
  if (place.kind === 'modules') {
    modules.find(({ id }) => id === place.id)?.items.push(added);
    itemId = added.id;
  } else {
    Object.assign(itemsOf(modules).find(({ id }) => id === place.id) ?? {}, { content });
  }
  keepModules(token, course, { revision: revision + 1, modules });
  return { itemId, course: readModules(token, course, false) };
}

/** Lessons of one package. Without a title they go in the module it was sent to. */
export interface PackedGroup {
  title: string | null;
  lessons: string[];
}

/** Puts every lesson of a package in: folders become modules after the one it was sent to. */
export function putLessons(
  token: string,
  course: Course,
  moduleId: string,
  groups: readonly PackedGroup[],
): { itemId: string; itemIds: string[]; course: CourseModules } {
  const { revision, modules } = readModules(token, course, false);
  const at = modules.findIndex(({ id }) => id === moduleId);
  const packed = groups.map(({ title, lessons }) => ({
    id: randomUUID(),
    title,
    items: lessons.map((name): CourseItem => ({
      id: randomUUID(),
      title: name,
      description: null,
      content: { kind: 'scorm' },
      started: false,
    })),
  }));
  const loose = packed.filter(({ title }) => title === null);
  modules[at]?.items.push(...itemsOf(loose));
  modules.splice(at + 1, 0, ...packed.filter(({ title }) => title !== null));
  keepModules(token, course, { revision: revision + 1, modules });
  const itemIds = itemsOf(packed).map(({ id }) => id);
  return { itemId: itemIds[0] ?? '', itemIds, course: readModules(token, course, false) };
}

/** Gives a copied course the same modules and lessons, which nobody has started. */
export function copyModules(token: string, from: Course, to: Course): void {
  const divided = dividedFor(token).get(from.id);
  if (!divided) {
    return;
  }
  const modules = structuredClone(divided.modules).map((module) => ({
    ...module,
    id: randomUUID(),
    items: module.items.map((item) => ({ ...item, id: randomUUID(), started: false })),
  }));
  dividedFor(token).set(to.id, { revision: 0, modules });
}
