import { type Selection, selected } from '../../assessment-skills.js';
import * as schema from '../../schema.js';
import {
  type GroupModeName,
  type PeerReviewJson,
  type PollJson,
  type QuestionSet,
} from '../../schema.js';
import { type Opening } from '../items/opening.js';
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

/** How groups do the lesson. In what was sent, left out means that it stays as it is. */
export interface ItemGroups {
  groupMode?: GroupModeName | null;
  groupSetId?: string | null;
}

/** What an item plays. */
export type ItemContentValues = Omit<PlacedContent, 'kind'> &
  LinkShown &
  ItemGroups &
  Selection & {
    kind: CourseItemKindName;
    /** A page has one, and a SCORM package can: what is written around it. */
    pageId?: string | null;
    /** Only an uploaded PDF, Word file or slide deck has one, and no address. */
    fileId?: string | null;
    /** The files after the first. Left out, what the item has stays while the first is the same. */
    moreFileIds?: string[];
    /** Only an uploaded video has one, and no address. */
    videoId?: string | null;
    /** Only a lesson of questions has one. */
    questionSet?: QuestionSet | null;
    /** Only a collection has one: its form and settings, as JSON. */
    collection?: string | null;
    /** Only an assignment has them. The ways are written as `text,link`. */
    instructions?: string | null;
    handInWays?: string | null;
    /** Only an assignment that other learners review has it. */
    peerReview?: PeerReviewJson | null;
    /** Only a poll has one. */
    poll?: PollJson | null;
    /** The author did not say whether files can come too: an item that is there stays as it is. */
    filesNotSaid?: true;
  };

/** Content without an address: the item keeps its uploaded file, and the share to watch changes. */
export interface KeptFile {
  kind: 'video';
  completionPercent: number;
}

export const keepsFile = (content: ItemContentValues | KeptFile): content is KeptFile =>
  !('contentUrl' in content);

/** What only an assignment or a poll has. */
const askedColumns = ({
  instructions = null,
  handInWays = null,
  peerReview = null,
  poll = null,
}: ItemContentValues) => ({ instructions, handInWays, peerReview, poll });

export function itemColumns({
  kind,
  pageId = null,
  fileId = null,
  moreFileIds = [],
  videoId = null,
  questionSet = null,
  collection = null,
  groupMode = null,
  groupSetId = null,
  filesNotSaid: _said,
  ...content
}: ItemContentValues) {
  const skillIds = selected({ kind, ...content });
  return {
    ...placedColumns({ kind, ...content }),
    ...linkColumns(content),
    kind,
    pageId,
    fileId,
    moreFileIds,
    videoId,
    questionSet,
    collection,
    groupMode,
    groupSetId,
    ...askedColumns({ kind, ...content }),
    ...(skillIds.length > 0 && { skillIds }),
  };
}

/** What is not at an address of its own: it was uploaded, or written here. */
const WITHOUT_ADDRESS: readonly CourseKindName[] = [
  'scorm',
  'cmi5',
  'page',
  'file',
  'session',
  'questions',
  'collection',
  'assignment',
  'poll',
];

interface Playing {
  kind: CourseKindName;
  contentUrl: string | null;
}

/**
 * Whether what a course without modules plays can become an item as it is. Its uploaded video
 * cannot yet; an item gets one by an upload, or from the library.
 */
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
export const OPENED_ITEM_KINDS = [
  'link',
  'video',
  'scorm',
  'cmi5',
  'page',
  'file',
  'lti',
  'session',
  'questions',
  'collection',
  'assignment',
  'poll',
] as const;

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
export interface ItemValues extends Selection, ItemGroups, Partial<Opening> {
  optional?: boolean;
  hidden?: boolean;
  kind: CourseItemKindName;
  title: string;
  description: string | null;
  /** Shown before it in the outline. Null when there is none. */
  textAbove?: string | null;
  /** Null for an uploaded package, video or file, and a page. */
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
  /** Only an uploaded PDF, Word file or slide deck has one. Several items can share it. */
  fileId: string | null;
  /** The files after the first, in order. Left out for none. */
  moreFileIds?: string[];
  /** Only an uploaded video has one: its file. */
  videoId: string | null;
  /** Only a lesson of questions has one. */
  questionSet?: QuestionSet | null;
  /** Only a collection has one: its form and settings, as JSON. */
  collection?: string | null;
  /** Only an assignment has them. The ways are written as `text,link`. */
  instructions?: string | null;
  handInWays?: string | null;
  peerReview?: PeerReviewJson | null;
  /** Only a poll has one: what it asks. */
  poll?: PollJson | null;
}

export interface StoredItem extends ItemValues {
  id: string;
  /** The place it is stored at. Left out for the one item of a course that was never divided. */
  position?: number;
}

/** A module as it is kept, with its items in order. */
export interface StoredModule extends Partial<Opening> {
  id: string;
  title: string;
  hidden?: boolean;
  /** Shown after its last lesson. Null when there is none. */
  textBelow?: string | null;
  items: StoredItem[];
}

/** An item as an author sends it: with its id to keep it, without one to add it. */
export interface IncomingItem extends ItemValues {
  id?: string;
  /** Set on a new one that was copied from the library. */
  libraryItemId?: string;
}

export interface IncomingModule extends Partial<Opening> {
  id?: string;
  title: string;
  hidden?: boolean;
  textBelow?: string | null;
  items: IncomingItem[];
}
