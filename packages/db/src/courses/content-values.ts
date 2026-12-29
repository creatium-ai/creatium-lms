import { and, eq, inArray, isNotNull, or, sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { ChoiceExpiredError, readChoice } from '../lti/choices.js';
import { holdLiveLtiTool } from '../lti/tools.js';
import { courses, type courseItems } from '../schema.js';

export type CourseRow = typeof courses.$inferSelect;
export type CourseKindName = NonNullable<CourseRow['kind']>;

export interface CourseContentValues {
  kind: CourseKindName;
  /**
   * Null for content that is not at an address, such as an uploaded package. Left out, the
   * course's uploaded video stays and only the share to watch changes.
   */
  contentUrl?: string | null;
  completionRule: NonNullable<CourseRow['completionRule']>;
  completionPercent?: number | null;
  durationSeconds?: number | null;
  /** For a course or a lesson that is a tool; `contentUrl` empty means the tool's own target link. */
  ltiToolId?: string | null;
  choiceId?: string;
  ltiParams?: string | null;
  /** Only a coach or roleplay has one: the id its own server knows it by. */
  launchTargetId?: string | null;
}

export type LinkActivityName = NonNullable<(typeof courseItems.$inferSelect)['activity']>;
export type LinkOpeningName = (typeof courseItems.$inferSelect)['openIn'];

/** What only a link that is an item has, of a course or of the library. */
export interface LinkShown {
  /** What someone does there. Without one it is a web page. */
  activity?: LinkActivityName | null;
  /** Left out, it opens in a new tab. */
  openIn?: LinkOpeningName;
  /** Its frame may use the microphone, the camera and the screen. */
  mayRecord?: boolean;
}

export const linkColumns = ({ activity = null, openIn = 'tab', mayRecord = false }: LinkShown) => ({
  activity,
  openIn,
  mayRecord,
});

const ruleColumns = (content: CourseContentValues) => ({
  kind: content.kind,
  completionRule: content.completionRule,
  completionPercent: content.completionPercent ?? null,
});

/** Content that says where it is, or that it is nowhere, with everything it writes. */
export type PlacedContent = CourseContentValues & { contentUrl: string | null };

export const placedColumns = (content: PlacedContent) => ({
  ...ruleColumns(content),
  contentUrl: content.contentUrl,
  videoId: null,
  durationSeconds: content.durationSeconds ?? null,
  ltiToolId: content.ltiToolId ?? null,
  ltiParams: content.ltiParams ?? null,
  launchTargetId: content.launchTargetId ?? null,
});

/** A course with nothing to open. */
export const NO_CONTENT = {
  kind: null,
  contentUrl: null,
  completionRule: null,
  completionPercent: null,
  durationSeconds: null,
  launchTargetId: null,
  ltiToolId: null,
  ltiParams: null,
} as const;

export const CONTENT_COLUMNS = [
  'kind',
  'contentUrl',
  'completionRule',
  'completionPercent',
  'durationSeconds',
  'ltiToolId',
  'ltiParams',
  'launchTargetId',
  'videoId',
] as const satisfies (keyof ReturnType<typeof placedColumns>)[];

/** The columns content writes. Anything in place of an uploaded video lets the video go. */
export const contentColumns = (content: CourseContentValues) =>
  content.contentUrl === undefined
    ? ruleColumns(content)
    : placedColumns({ ...content, contentUrl: content.contentUrl });

// It reads as the course's one item, so a save of its modules from before this change is refused.
export const newContent = (content: CourseContentValues) => ({
  ...contentColumns(content),
  modulesRevision: sql`${courses.modulesRevision} + 1`,
});

/**
 * What opens a tool names one that is registered and not removed, held so that a removal waits;
 * an empty `contentUrl` takes the tool's target link. Undefined when there is no such tool.
 */
export async function withLiveTool<T extends CourseContentValues>(
  tx: Transaction,
  organisationId: string,
  content: T,
  userId?: string | null,
  previous?: { ltiToolId: string | null; contentUrl: string | null; ltiParams?: string | null },
): Promise<T | undefined> {
  if (content.kind !== 'lti') {
    return { ...content, ltiToolId: null };
  }
  const tool = content.ltiToolId
    ? await holdLiveLtiTool(tx, organisationId, content.ltiToolId)
    : undefined;
  if (!tool) {
    return undefined;
  }
  const contentUrl = content.contentUrl || tool.targetLinkUri;
  const same = previous?.ltiToolId === tool.id && previous.contentUrl === contentUrl;
  const saved = same ? previous.ltiParams : undefined;
  const owner = { organisationId, userId };
  const ltiParams = content.choiceId
    ? await choiceFor(tx, owner, content.choiceId, { toolId: tool.id, url: contentUrl, saved })
    : (saved ?? content.ltiParams);
  return { ...content, contentUrl, ltiParams };
}

/** Whether it can be opened as it is: a video at an address needs its length. */
export const isLaunchable = (content: CourseContentValues): boolean =>
  content.kind !== 'video' ||
  content.contentUrl === undefined ||
  (content.durationSeconds ?? null) !== null;

/** For a stored course that is played as a whole: it has something to open, and a video its length. */
export const launchable = or(
  inArray(courses.kind, ['link', 'scorm', 'cmi5', 'coach', 'roleplay', 'lti']),
  and(eq(courses.kind, 'video'), isNotNull(courses.durationSeconds)),
);

async function choiceFor(
  tx: Transaction,
  owner: { organisationId: string; userId?: string | null },
  id: string,
  { toolId, url, saved }: { toolId: string; url: string; saved?: string | null },
) {
  const { organisationId, userId } = owner;
  const found = userId && (await readChoice(tx, id, { organisationId, userId }));
  // A draft may still carry its last reference after the temporary row was pruned.
  if (!found && saved && (JSON.parse(saved) as { choiceId?: string }).choiceId === id) {
    return saved;
  }
  const choice = found && found.choice;
  if (!choice || choice.toolId !== toolId || choice.outcome !== 'chosen' || choice.url !== url) {
    throw new ChoiceExpiredError();
  }
  return choice.params;
}
