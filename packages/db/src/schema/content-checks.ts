import { sql } from 'drizzle-orm';
import { boolean, check, foreignKey, index, text, type AnyPgColumn } from 'drizzle-orm/pg-core';
import { lessonFiles } from './lesson-files.js';
import { lessonPages } from './lesson-pages.js';
import { ltiTools } from './lti-tools.js';

/** What someone does at a link. The same as the API's shapes. */
export const LINK_ACTIVITIES = ['video', 'assessment', 'roleplay', 'coach', 'simulation'] as const;
export const LINK_OPENINGS = ['tab', 'frame'] as const;

/** A tool may be an assessment. A link without an activity is a web page. */
export const linkShownColumns = () => ({
  activity: text('activity', { enum: LINK_ACTIVITIES }),
  openIn: text('open_in', { enum: LINK_OPENINGS }).notNull().default('tab'),
  /** Its frame may use the microphone, the camera and the screen. */
  mayRecord: boolean('may_record').notNull().default(false),
});

type ContentColumns = Record<
  | 'kind'
  | 'completionRule'
  | 'contentUrl'
  | 'durationSeconds'
  | 'completionPercent'
  | 'launchTargetId'
  | 'activity'
  | 'openIn'
  | 'mayRecord'
  | 'pageId'
  | 'fileId',
  AnyPgColumn
> & {
  /** Only an item of a course has one: its uploaded video. */
  videoId?: AnyPgColumn;
  /** Only an item of a course has it: which questions its lesson asks. */
  questionSet?: AnyPgColumn;
  /** Only an item of a course has one: the form of a collection. */
  collection?: AnyPgColumn;
  /** Only an item of a course can have files after its first. */
  moreFileIds?: AnyPgColumn;
  /** Only an item of a course has it: what to do in an assignment. */
  instructions?: AnyPgColumn;
  /** Set on an item that left its course. It lets go of its file, so the clean-up can take it. */
  removedAt?: AnyPgColumn;
  /** Only an item of a course has one: what a poll asks. */
  poll?: AnyPgColumn;
};

/** A video plays an address or an uploaded file, never both. A removed one may have neither. */
const videoSource = ({ contentUrl, videoId, removedAt }: ContentColumns) =>
  videoId && removedAt
    ? sql`(${contentUrl} is null or ${videoId} is null)
      and (${contentUrl} is not null or ${videoId} is not null or ${removedAt} is not null)`
    : sql`${contentUrl} is not null`;

/** What is written in an item belongs to the same organisation. It is kept while an item names it. */
const pageOfOrganisation = (table: string, t: Record<'pageId' | 'organisationId', AnyPgColumn>) => [
  foreignKey({
    name: `${table}_page_organisation_fk`,
    columns: [t.pageId, t.organisationId],
    foreignColumns: [lessonPages.id, lessonPages.organisationId],
  }),
  index(`${table}_page`)
    .on(t.pageId)
    .where(sql`${t.pageId} is not null`),
];

/** An uploaded file belongs to the same organisation. It is kept while an item names it. */
const fileOfOrganisation = (table: string, t: Record<'fileId' | 'organisationId', AnyPgColumn>) => [
  foreignKey({
    name: `${table}_file_organisation_fk`,
    columns: [t.fileId, t.organisationId],
    foreignColumns: [lessonFiles.id, lessonFiles.organisationId],
  }),
  index(`${table}_file`)
    .on(t.fileId)
    .where(sql`${t.fileId} is not null`),
];

/** A removed item has let go of its file. */
const fileFitsKind = ({ kind, fileId, removedAt }: ContentColumns) =>
  removedAt
    ? sql`(${fileId} is null or ${kind} = 'file')
      and (${fileId} is not null or ${kind} <> 'file' or ${removedAt} is not null)`
    : sql`(${fileId} is not null) = (${kind} = 'file')`;

/** What is there to read is done when someone says so, and one with several files when opened. */
const readRule = ({ kind, completionRule, moreFileIds }: ContentColumns) =>
  moreFileIds
    ? sql`(${kind} in ('page', 'file') and ${completionRule} = 'on_confirm'
      or ${kind} = 'file' and ${completionRule} = 'on_open')`
    : sql`${kind} in ('page', 'file') and ${completionRule} = 'on_confirm'`;

/** The tool an item opens is of the same organisation, and no other kind of item names one. */
const toolOfOrganisation = (
  table: string,
  t: Record<'kind' | 'ltiToolId' | 'organisationId', AnyPgColumn>,
) => [
  check(`${table}_lti_tool_fits_kind`, sql`(${t.ltiToolId} is not null) = (${t.kind} = 'lti')`),
  foreignKey({
    name: `${table}_lti_tool_fk`,
    columns: [t.ltiToolId, t.organisationId],
    foreignColumns: [ltiTools.id, ltiTools.organisationId],
  }),
  index(`${table}_lti_tool`)
    .on(t.ltiToolId)
    .where(sql`${t.ltiToolId} is not null`),
];

/** What an item names besides an address. */
export const namedByItem = (
  table: string,
  t: Record<'kind' | 'pageId' | 'fileId' | 'ltiToolId' | 'organisationId', AnyPgColumn>,
) => [
  ...pageOfOrganisation(table, t),
  ...fileOfOrganisation(table, t),
  ...toolOfOrganisation(table, t),
];

/** A written page is required for a page lesson and optional around a SCORM package. */
const pageFitsKind = (table: string, t: ContentColumns) =>
  check(
    `${table}_page_fits_kind`,
    sql`case ${t.kind} when 'page' then ${t.pageId} is not null
      when 'scorm' then true else ${t.pageId} is null end`,
  );

/** Only an item can be a classroom session. Its dates are in `session_dates`. */
const orSession = (t: ContentColumns) =>
  t.videoId
    ? sql`
    or (${t.kind} = 'session' and ${t.completionRule} = 'on_result'
      and ${t.contentUrl} is null and ${t.durationSeconds} is null and ${t.completionPercent} is null)`
    : sql``;

/** Only a content package is done when it is opened: nothing in it reports. */
const packageRule = ({ kind, completionRule }: ContentColumns) =>
  sql`(${kind} in ('scorm', 'cmi5') and ${completionRule} = 'content_reports'
        or ${kind} = 'scorm' and ${completionRule} = 'on_open')`;

/** Only a course has lessons of questions, and only enough right answers complete one. */
const orQuestions = (t: ContentColumns) =>
  t.questionSet
    ? sql`
    or (${t.kind} = 'questions' and ${t.completionRule} = 'on_result'
      and ${t.contentUrl} is null and ${t.durationSeconds} is null and ${t.completionPercent} is null)`
    : sql``;

/** Only an item of a course can be a collection. What somebody adds to it can finish it. */
const orCollection = (t: ContentColumns) =>
  t.collection
    ? sql`
    or (${t.kind} = 'collection' and ${t.completionRule} = 'on_result'
      and ${t.contentUrl} is null and ${t.durationSeconds} is null and ${t.completionPercent} is null)`
    : sql``;

/** The library has no polls. */
const orPoll = (t: ContentColumns) =>
  t.poll
    ? sql`
    or (${t.kind} = 'poll' and ${t.completionRule} = 'on_answer'
      and ${t.contentUrl} is null and ${t.durationSeconds} is null and ${t.completionPercent} is null)`
    : sql``;

/** Only a course has assignments, and only a trainer completes one. */
const orAssignment = (t: ContentColumns) =>
  t.instructions
    ? sql`
    or (${t.kind} = 'assignment' and ${t.completionRule} = 'on_result'
      and ${t.contentUrl} is null and ${t.durationSeconds} is null and ${t.completionPercent} is null)`
    : sql``;

/** As for a course's own content, which `courses_rule_fits_kind` holds to the same. */
export const contentChecks = (table: string, t: ContentColumns) => [
  check(
    `${table}_rule_fits_kind`,
    sql`(${t.kind} = 'link' and ${t.completionRule} in ('on_open', 'on_confirm')
      and ${t.contentUrl} is not null and ${t.durationSeconds} is null and ${t.completionPercent} is null)
    or (${t.kind} = 'video' and ${t.completionRule} = 'watched_share'
      and ${videoSource(t)} and ${t.completionPercent} is not null and ${t.completionPercent} between 1 and 100)
    or (${t.kind} in ('coach', 'roleplay') and ${t.completionRule} = 'on_result'
      and ${t.contentUrl} is not null and ${t.contentUrl} !~ '[?#]'
      and ${t.durationSeconds} is null and ${t.completionPercent} is null)
    or (${packageRule(t)}
      and ${t.contentUrl} is null and ${t.durationSeconds} is null and ${t.completionPercent} is null)
    or (${t.kind} = 'lti' and ${t.completionRule} = 'tool_reports'
      and ${t.contentUrl} is not null and ${t.durationSeconds} is null and ${t.completionPercent} is null)
    or (${readRule(t)}
      and ${t.contentUrl} is null and ${t.durationSeconds} is null and ${t.completionPercent} is null)${orSession(t)}${orQuestions(t)}${orCollection(t)}${orAssignment(t)}${orPoll(t)}`,
  ),
  pageFitsKind(table, t),
  check(`${table}_file_fits_kind`, fileFitsKind(t)),
  check(
    `${table}_launch_target_fits_kind`,
    sql`(${t.launchTargetId} is not null) = (${t.kind} in ('coach', 'roleplay'))`,
  ),
  check(
    `${table}_activity_fits_kind`,
    sql`${t.activity} is null or (${t.kind} = 'lti' and ${t.activity} = 'assessment')
      or (${t.kind} = 'link'
      and ${t.activity} in ('video', 'assessment', 'roleplay', 'coach', 'simulation'))`,
  ),
  check(
    `${table}_open_in_fits_kind`,
    sql`${t.openIn} = 'tab' or (${t.openIn} = 'frame' and ${t.kind} = 'link')`,
  ),
  check(
    `${table}_may_record_fits_activity`,
    sql`not ${t.mayRecord} or (${t.openIn} = 'frame' and ${t.activity} is not null
      and ${t.activity} in ('roleplay', 'coach', 'simulation'))`,
  ),
  check(`${table}_launch_target_plain`, sql`${t.launchTargetId} ~ '^[A-Za-z0-9_-]{1,128}$'`),
];
