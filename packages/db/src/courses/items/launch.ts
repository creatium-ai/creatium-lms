import { and, eq, sql } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import * as schema from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { holdAccessOrRefuse, unlessRefused } from '../access.js';
import { changeAttempt, RETURNING_ATTEMPT, type AttemptState } from '../attempt-state.js';
import { type CourseRow } from '../authoring.js';
import { creditLaunchTime } from '../content-result.js';
import {
  fitsKinds,
  holdCourse,
  launchCourse,
  LAUNCHED_AGAIN,
  mayStart,
  whyNotLaunched,
  withinLength,
  type Alongside,
  type LaunchRefusal,
  type LaunchRequest,
  type LaunchResult,
} from '../launch.js';
import { type CourseItemRow } from '../modules/values.js';
import { notDeleted } from '../not-deleted.js';
import { rowsOf } from '../raw.js';
import { unopened } from '../unopened.js';
import { waitsForTab } from '../scorm/tab-pages.js';
import { opensLater } from './in-order.js';
import { isShown, THE_ITEM } from './shown.js';

const { courseItems, courses } = schema;

export interface ItemLaunchRequest extends LaunchRequest {
  itemId: string;
  /** Where the caller is about to open it. If its author chose another place since, nothing starts. */
  openIn?: CourseItemRow['openIn'];
}

// The course is held for sharing, so an item found here is not taken out or hidden before the
// launch ends.
export async function findItem(
  tx: Transaction,
  { courseId, itemId }: Pick<ItemLaunchRequest, 'courseId' | 'itemId'>,
): Promise<CourseItemRow | undefined> {
  const [item] = await tx
    .select()
    .from(courseItems)
    .where(and(eq(courseItems.id, itemId), eq(courseItems.courseId, courseId), isShown(THE_ITEM)));
  return item;
}

/** The course's own row, made or held: before any row of an item, as everywhere. */
async function holdEnrolment(tx: Transaction, request: LaunchRequest): Promise<string | undefined> {
  const [row] = await rowsOf<{ enrolmentId: string }>(
    tx,
    sql`insert into attempts (organisation_id, enrolment_id, number)
        select e.organisation_id, e.id, 1
        from enrolments e
        join courses c on c.id = e.course_id
        join users u on u.id = e.user_id
        where ${mayStart(request)}
        on conflict (enrolment_id, number) do update set
          -- Where only marks by hand had made it, this is the start.
          started_at = case when ${unopened} then now() else attempts.started_at end,
          last_activity_at = greatest(attempts.last_activity_at, now())
        returning enrolment_id::text as "enrolmentId"`,
  );
  return row?.enrolmentId;
}

// Numbers only keep the rows of one enrolment apart. The course's row is held, so none is taken.
async function writeAttempt(
  tx: Transaction,
  enrolmentId: string,
  item: CourseItemRow,
  launchId: string,
): Promise<AttemptState | undefined> {
  const waits = await waitsForTab(tx, { ...item, itemId: item.id });
  const opens = sql`i.completion_rule = 'on_open' and not ${waits}::boolean`;
  const launch = sql`jsonb_strip_nulls(jsonb_build_object('launchId', ${launchId}::text, 'videoId', i.video_id::text))`;
  return changeAttempt(
    tx,
    sql`insert into attempts
          (organisation_id, enrolment_id, item_id, number, state, progress, completed_at)
        select i.organisation_id, ${enrolmentId}::uuid, i.id,
               (select max(a.number) + 1 from attempts a where a.enrolment_id = ${enrolmentId}),
               ${launch},
               case when ${opens} then 1 else 0 end,
               case when ${opens} then now() end
        from course_items i
        where i.id = ${item.id}
        on conflict (enrolment_id, item_id) where item_id is not null
        do update set ${LAUNCHED_AGAIN}
        ${RETURNING_ATTEMPT}`,
  );
}

type Refused = 'item_not_found' | 'wrong_kind' | 'opens_after';

/** Why the item is not opened now and in this way. Undefined when it is. */
async function whyNotOpened(
  tx: Transaction,
  request: ItemLaunchRequest,
  { course, item }: { course: CourseRow; item: CourseItemRow },
): Promise<Refused | undefined> {
  const isElsewhere = request.openIn !== undefined && request.openIn !== item.openIn;
  if (isElsewhere || !fitsKinds(item, request.kinds)) {
    return 'wrong_kind';
  }
  return (await opensLater(tx, request, course.inOrder)) ? 'opens_after' : undefined;
}

// The item is said last: someone with no standing learns only what any other launch tells them.
async function whyRefused(
  db: Database,
  request: LaunchRequest,
  refused: Refused | undefined,
): Promise<LaunchRefusal> {
  const why = await whyNotLaunched(db, request);
  return why === 'changed' && refused ? refused : why;
}

// A course that was never divided is read as one item with the course's own id.
async function isTheCourse(db: Database, { itemId, courseId }: ItemLaunchRequest) {
  const rows = await db
    .select({ id: courses.id })
    .from(courses)
    .where(
      and(
        eq(courses.id, courseId),
        eq(courses.id, itemId),
        eq(courses.hasModules, false),
        notDeleted,
      ),
    );
  return rows.length > 0;
}

/** Starts the person's attempt at one item of a course, or carries on with it. */
export async function launchItem(
  db: Database,
  request: ItemLaunchRequest,
  alongside?: Alongside,
): Promise<LaunchResult> {
  if (await isTheCourse(db, request)) {
    return launchCourse(db, request, alongside);
  }
  const launchId = crypto.randomUUID();
  let refused: Refused | undefined;
  const launched = await unlessRefused(db, async (tx) => {
    const course = await holdCourse(tx, request);
    const item = course && (await findItem(tx, request));
    if (!item) {
      refused = 'item_not_found';
      return undefined;
    }
    const enrolmentId = await holdEnrolment(tx, request);
    // The course attempt serialises commits with launches. A negative rule can close as
    // another lesson finishes, so check it under that lock and undo the write on refusal.
    refused = await whyNotOpened(tx, request, { course, item });
    if (refused) {
      tx.rollback();
    }
    // Asked again and held, as the item's row is written by a second statement. A change that
    // came first takes back the course's own row too. The enrolment is held after the attempts'
    // rows, as every writer does, so the check cannot come before the first write.
    if (enrolmentId) {
      await holdAccessOrRefuse(tx, sql`${enrolmentId}::uuid`);
    }
    const attempt = enrolmentId && (await writeAttempt(tx, enrolmentId, item, launchId));
    if (!attempt) {
      return undefined;
    }
    const time = await alongside?.(tx, { attempt, course, item, launchId });
    return { attempt: await creditLaunchTime(tx, attempt, time), course, item };
  });
  if (!launched) {
    return { status: await whyRefused(db, request, refused) };
  }
  const attempt = withinLength(launched.attempt, launched.item.durationSeconds);
  return { ...launched, status: 'launched', attempt, launchId };
}
