import { sql, type SQL } from 'drizzle-orm';
import { type Database } from '../sign-in.js';
import { stillOpen } from './access.js';
import { AN_ITEM, THE_COURSE, type Content } from './attempt-content.js';
import {
  ATTEMPT_COLUMNS,
  changeAttempt,
  RETURNING_ATTEMPT,
  toAttemptState,
  type AttemptRow,
  type AttemptState,
} from './attempt-state.js';
import { holdAttempt } from './items/total.js';
import { hasOneFileSince, spentOnThis, whilePlaying } from './played-file.js';
import { rowsOf } from './raw.js';
import { seenWith, type AddSeen, type SeenParts } from './seen.js';
import { resumeState } from './resume-state.js';

/** How often a video player is asked to report while it plays. */
export const REPORT_EVERY_SECONDS = 30;
/** The most play time one report can add: a few missed reports are forgiven, a long gap is not. */
export const MAX_CREDIT_SECONDS = 3 * REPORT_EVERY_SECONDS;
// The length is entered in whole seconds, so the real video may end just short of it.
const GRACE_SECONDS = 1;
// The grace is never more than half of what is required, so nothing completes unwatched.
const requiredSeconds = ({ row }: Content): SQL => sql`greatest(
  ${row}.duration_seconds * ${row}.completion_percent / 100.0 - ${GRACE_SECONDS},
  ${row}.duration_seconds * ${row}.completion_percent / 200.0)`;

export interface AttemptOwner {
  organisationId: string;
  userId: string;
  attemptId: string;
}

export interface ProgressReport extends AttemptOwner {
  /** The launch that started this player. A report of an earlier launch changes nothing. */
  launchId: string;
  /** Play time of the whole attempt so far, as the player counts it. */
  watchedSeconds: number;
  positionSeconds: number;
  /**
   * The uploaded file this player shows. Of a file the attempt no longer plays, nothing counts, and
   * nor does a report without this once the file was replaced during the launch.
   */
  videoId?: string;
  /** The order in which this launch sent the report. Older clients omit it. */
  reportSequence?: number;
  /** Adds the parts this player showed. Without it all play time counts, as it did before. */
  addSeen?: AddSeen;
}

/**
 * `wrong_rule`: the course is not completed this way. `changed`: asking again settles it.
 * `superseded`: the course was launched again, so this player's reports no longer count.
 * `item_not_found`: the course is there, and this item was taken out of it.
 */
export type AttemptRefusal =
  | 'not_found'
  | 'not_enrolled'
  | 'not_published'
  | 'item_not_found'
  | 'access_ended'
  | 'wrong_rule'
  | 'changed'
  | 'superseded';

export type AttemptResult = { status: 'ok'; attempt: AttemptState } | { status: AttemptRefusal };

const isOpenAndMine = (owner: AttemptOwner, content: Content): SQL => sql`
  attempts.id = ${owner.attemptId} and attempts.organisation_id = ${owner.organisationId}
    and attempts.completed_at is null
    and e.id = attempts.enrolment_id and e.user_id = ${owner.userId} and e.removed_at is null
    and ${stillOpen()} and ${content.isIt} and ${content.isThere}`;

// The attempt must be the caller's, open, with a standing enrolment in a published course.
const mine = (owner: AttemptOwner, content: Content, rule: SQL): SQL => sql`
  from enrolments e, ${content.tables}
  where ${isOpenAndMine(owner, content)} and ${rule}`;

interface Standing extends AttemptRow {
  setAside: boolean;
  removed: boolean;
  published: boolean;
  open: boolean;
  there: boolean;
  fits: boolean;
  current: boolean;
  ofFile: boolean;
}

/** What makes a report count: the way its content is completed, and the launch it comes from. */
interface Rules {
  fits: (content: Content) => SQL;
  launch: SQL;
  /** Whether it is of the file the attempt plays now. One of an older file changes nothing. */
  file?: SQL;
  /** The write reads the attempt first, so it is held also when it is at the course itself. */
  readsFirst?: boolean;
}

// Only after a write that touched nothing. A finished attempt answers what is stored, and so does
// one that plays another file than the report is of.
async function unchangedOrWhy(
  db: Database,
  owner: AttemptOwner,
  content: Content,
  { fits, launch, file = sql`true` }: Rules,
): Promise<AttemptResult> {
  const [found] = await rowsOf<Standing>(
    db,
    sql`select ${ATTEMPT_COLUMNS}, attempts.number < 0 as "setAside",
               e.removed_at is not null as "removed",
               ${stillOpen()} as "open", c.published as "published", ${content.isThere} as "there", coalesce(${fits(content)}, false) as "fits",
               coalesce(${launch}, false) as "current", coalesce(${file}, false) as "ofFile"
        from attempts, enrolments e, ${content.tables}
        where attempts.id = ${owner.attemptId} and e.id = attempts.enrolment_id
          and ${content.isIt} and e.user_id = ${owner.userId}
          and attempts.organisation_id = ${owner.organisationId}`,
  );
  if (!found) {
    return { status: 'not_found' };
  }
  const closed: [boolean, AttemptRefusal][] = [
    // The course was begun again since, to renew the certificate.
    [found.setAside, 'superseded'],
    [found.removed, 'not_enrolled'],
    [!found.published, 'not_published'],
    [!found.open, 'access_ended'],
    [!found.there, 'item_not_found'],
  ];
  const mayChange: [boolean, AttemptRefusal][] = [
    [!found.current, 'superseded'],
    [!found.fits, 'wrong_rule'],
    [found.ofFile, 'changed'],
  ];
  const order = found.completedAt === null ? [...closed, ...mayChange] : closed;
  const status = order.find(([refused]) => refused)?.[1];
  return status ? { status } : { status: 'ok', attempt: toAttemptState(found) };
}

async function contentOf(db: Database, owner: AttemptOwner): Promise<Content | undefined> {
  const [found] = await rowsOf<{ ofItem: boolean }>(
    db,
    sql`select attempts.item_id is not null as "ofItem"
        from attempts join enrolments e on e.id = attempts.enrolment_id
        where attempts.id = ${owner.attemptId}
          and attempts.organisation_id = ${owner.organisationId} and e.user_id = ${owner.userId}`,
  );
  return found && (found.ofItem ? AN_ITEM : THE_COURSE);
}

/** Writes the caller's attempt, at a course or at an item of one, or says why it cannot. */
async function change(
  db: Database,
  owner: AttemptOwner,
  rules: Rules,
  write: (content: Content, on: Database) => SQL | Promise<SQL>,
): Promise<AttemptResult> {
  const attemptAt = async (on: Database, content: Content): Promise<AttemptResult> => {
    const attempt = await changeAttempt(on, await write(content, on));
    return attempt ? { status: 'ok', attempt } : unchangedOrWhy(on, owner, content, rules);
  };
  const content = await contentOf(db, owner);
  if (!content || (content === THE_COURSE && !rules.readsFirst)) {
    return attemptAt(db, THE_COURSE);
  }
  return db.transaction(async (tx) => {
    await holdAttempt(tx, sql`${owner.attemptId}::uuid`);
    // A renewal can have set the lesson aside while this waited. It is looked up as it is now.
    return attemptAt(tx, (await contentOf(tx, owner)) ?? content);
  });
}

const isVideo = ({ row }: Content): SQL => sql`${row}.kind = 'video'`;

const isCurrent = ({ launchId }: ProgressReport): SQL =>
  sql`attempts.state->>'launchId' = ${launchId}::text`;

// A page from before this does not say which file it shows. That is known only while its launch
// has had one: after a replacement, its reports count again from the next launch.
const isOfFile = ({ videoId, launchId }: ProgressReport): SQL =>
  videoId === undefined
    ? hasOneFileSince(launchId)
    : sql`attempts.state->>'videoId' = ${videoId.toLowerCase()}::text`;

function recorded(report: ProgressReport, content: Content, seen: SeenParts | undefined): SQL {
  const claimed = sql`${report.watchedSeconds}::float8`;
  // Written out in each place it is used: every use must read the row this statement locks.
  const credited = sql`(attempts.time_spent_seconds + least(
    greatest(${claimed} - attempts.time_spent_seconds, 0),
    greatest(extract(epoch from now() - attempts.last_activity_at)::float8, 0),
    ${MAX_CREDIT_SECONDS}::float8))`;
  // Playing a part again takes time and shows nothing new.
  const spent = spentOnThis(credited);
  const shown = seen ? sql`least(${spent}, ${seen.seconds}::float8)` : spent;
  const counted = whilePlaying(content.file, shown);
  const kept = seen
    ? sql` || jsonb_build_object('seen', ${JSON.stringify(seen.stretches)}::jsonb)`
    : sql``;
  return sql`update attempts set
          time_spent_seconds = ${credited},
          progress = greatest(attempts.progress,
            least(1, ${counted} / ${content.row}.duration_seconds)),
          state = ${resumeState(report, sql`${content.row}.duration_seconds`, claimed)}${kept},
          -- The clock is where credit is counted from: a report that adds nothing leaves it.
          last_activity_at = case when ${credited} > attempts.time_spent_seconds
            then greatest(attempts.last_activity_at, now()) else attempts.last_activity_at end,
          completed_at = case when ${counted} >= ${requiredSeconds(content)} then now() end
        ${mine(report, content, sql`${isVideo(content)} and ${isCurrent(report)} and ${isOfFile(report)}`)}
        ${RETURNING_ATTEMPT}`;
}

/**
 * Records how far a video has been played, crediting no more time than has really passed. What
 * counts is the time spent or how much of the video was seen, whichever is less.
 */
export async function reportProgress(db: Database, report: ProgressReport): Promise<AttemptResult> {
  const { addSeen: add } = report;
  const rules = {
    fits: isVideo,
    launch: isCurrent(report),
    file: isOfFile(report),
    readsFirst: add !== undefined,
  };
  return change(db, report, rules, async (content, on) => {
    const durationSeconds = sql`${content.row}.duration_seconds`;
    const from = sql`from attempts, enrolments e, ${content.tables}
      where ${isOpenAndMine(report, content)}`;
    return recorded(report, content, add && (await seenWith(on, { add, durationSeconds, from })));
  });
}

/**
 * Completes the caller's attempt at content with this rule. One that is completed stays as it is,
 * and is asked all the same whether the person may still open it.
 */
export function completeByRule(
  db: Database,
  owner: AttemptOwner,
  rule: 'on_confirm' | 'on_answer',
): Promise<AttemptResult> {
  const fits = ({ row }: Content): SQL => sql`${row}.completion_rule = ${rule}`;
  return change(
    db,
    owner,
    { fits, launch: sql`true` },
    (content) => sql`update attempts set
          progress = 1,
          completed_at = now(),
          last_activity_at = greatest(attempts.last_activity_at, now())
        ${mine(owner, content, fits(content))}
        ${RETURNING_ATTEMPT}`,
  );
}

/** The learner says they are done. Only for content whose rule is the learner's confirmation. */
export const confirmCompletion = (db: Database, owner: AttemptOwner): Promise<AttemptResult> =>
  completeByRule(db, owner, 'on_confirm');
