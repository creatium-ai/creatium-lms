import { type Selection, selected } from '../../assessment-skills.js';
import * as schema from '../../schema.js';
import {
  linkColumns,
  placedColumns,
  type CourseKindName,
  type LinkActivityName,
  type LinkOpeningName,
  type LinkShown,
  type PlacedContent,
} from '../content-values.js';

export type CourseModuleRow = typeof schema.courseModules.$inferSelect;
export type CourseItemRow = typeof schema.courseItems.$inferSelect;
export type CourseItemKindName = CourseItemRow['kind'];

/** What an item plays. An uploaded video is still for whole courses only. */
export type ItemContentValues = Omit<PlacedContent, 'kind'> &
  LinkShown &
  Selection & {
    kind: CourseItemKindName;
    /** A page has one, and a SCORM package can: what is written around it. */
    pageId?: string | null;
  };

export function itemColumns({ kind, pageId = null, ...content }: ItemContentValues) {
  const { videoId: _file, ...columns } = placedColumns({ kind, ...content });
  const skillIds = selected({ kind, ...content });
  return {
    ...columns,
    ...linkColumns(content),
    kind,
    pageId,
    ...(skillIds.length > 0 && { skillIds }),
  };
}

/** What is not at an address of its own: it was uploaded, or written here. */
const WITHOUT_ADDRESS: readonly CourseKindName[] = ['scorm', 'cmi5', 'page'];

interface Playing {
  kind: CourseKindName;
  contentUrl: string | null;
}

/** Whether what a course plays can be an item as it is: every other column is one items have too. */
export function canBeItem<T extends Playing>(
  content: T,
): content is T & { kind: CourseItemKindName } {
  const { kind, contentUrl } = content;
  const known = (schema.ITEM_KINDS as readonly CourseKindName[]).includes(kind);
  return known && (contentUrl !== null || WITHOUT_ADDRESS.includes(kind));
}

/**
 * The kinds a learner can open as an item. A coach or roleplay opens only as a whole course yet,
 * so with one as an item nobody could finish the course.
 */
export const OPENED_ITEM_KINDS = ['link', 'video', 'scorm', 'cmi5', 'page', 'lti'] as const;

const canBeOpened = ({ kind }: { kind: CourseKindName }): boolean =>
  (OPENED_ITEM_KINDS as readonly CourseKindName[]).includes(kind);

/**
 * Whether a course that was never divided can become one with what it plays as its first item. A
 * course that is a tool stays one: its scores are kept for the whole course.
 */
export const canBeFirstItem = (content: Playing): boolean =>
  canBeItem(content) && canBeOpened(content) && content.kind !== 'lti';

/** An item as an author knows it. */
export interface NamedItem {
  id?: string;
  title: string;
}

/** The first item that nobody could open. */
export function closedItem(
  modules: readonly { items: readonly (NamedItem & { kind: CourseKindName })[] }[],
): NamedItem | undefined {
  const closed = modules.flatMap(({ items }) => items).find((item) => !canBeOpened(item));
  return closed && { id: closed.id, title: closed.title };
}

/** What an author sets on an item. */
export interface ItemValues extends Selection {
  kind: CourseItemKindName;
  title: string;
  description: string | null;
  /** Null for an uploaded package and a page. */
  contentUrl: string | null;
  completionRule: CourseItemRow['completionRule'];
  completionPercent: number | null;
  /** Null for a video whose length is not known yet: its course cannot be published. */
  durationSeconds: number | null;
  /** Only a coach or roleplay has one: the id its own server knows it by. */
  launchTargetId: string | null;
  /** Only a tool has one: the tool its address belongs to. */
  ltiToolId: string | null;
  ltiParams?: string | null;
  /** What someone does at a link or an assessment tool. */
  activity: LinkActivityName | null;
  /** Only a link can open in a frame. */
  openIn: LinkOpeningName;
  /** Only a framed roleplay, coach or simulation can. */
  mayRecord: boolean;
  /** What is written in a page, or around a SCORM package. */
  pageId: string | null;
}

export interface StoredItem extends ItemValues {
  id: string;
}

/** A module as it is kept, with its items in order. */
export interface StoredModule {
  id: string;
  title: string;
  items: StoredItem[];
}

/** An item as an author sends it: with its id to keep it, without one to add it. */
export interface IncomingItem extends ItemValues {
  id?: string;
  /** Set on a new one that was copied from the library. */
  libraryItemId?: string;
}

export interface IncomingModule {
  id?: string;
  title: string;
  items: IncomingItem[];
}

interface Holding {
  items: readonly { kind: CourseKindName; durationSeconds: number | null }[];
}

/** Whether learners could be given these modules: something to open, and every video's length. */
export function canBePublished(modules: readonly Holding[]): boolean {
  const items = modules.flatMap((module) => module.items);
  return (
    items.length > 0 &&
    items.every((item) => item.kind !== 'video' || item.durationSeconds !== null)
  );
}
