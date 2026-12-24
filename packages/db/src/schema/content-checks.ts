import { sql } from 'drizzle-orm';
import { boolean, check, text, type AnyPgColumn } from 'drizzle-orm/pg-core';

/** What someone does at a link. The same as the API's shapes. */
export const LINK_ACTIVITIES = ['video', 'assessment', 'roleplay', 'coach', 'simulation'] as const;
export const LINK_OPENINGS = ['tab', 'frame'] as const;

/** Only a link that is an item has these. Without an activity it is a web page. */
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
  | 'mayRecord',
  AnyPgColumn
>;

/** As for a course's own content, which `courses_rule_fits_kind` holds to the same. */
export const contentChecks = (table: string, t: ContentColumns) => [
  check(
    `${table}_rule_fits_kind`,
    sql`(${t.kind} = 'link' and ${t.completionRule} in ('on_open', 'on_confirm')
      and ${t.contentUrl} is not null and ${t.durationSeconds} is null and ${t.completionPercent} is null)
    or (${t.kind} = 'video' and ${t.completionRule} = 'watched_share'
      and ${t.contentUrl} is not null and ${t.completionPercent} is not null and ${t.completionPercent} between 1 and 100)
    or (${t.kind} in ('coach', 'roleplay') and ${t.completionRule} = 'on_result'
      and ${t.contentUrl} is not null and ${t.contentUrl} !~ '[?#]'
      and ${t.durationSeconds} is null and ${t.completionPercent} is null)
    or (${t.kind} in ('scorm', 'cmi5') and ${t.completionRule} = 'content_reports'
      and ${t.contentUrl} is null and ${t.durationSeconds} is null and ${t.completionPercent} is null)`,
  ),
  check(
    `${table}_launch_target_fits_kind`,
    sql`(${t.launchTargetId} is not null) = (${t.kind} in ('coach', 'roleplay'))`,
  ),
  check(
    `${table}_activity_fits_kind`,
    sql`${t.activity} is null or (${t.kind} = 'link'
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
