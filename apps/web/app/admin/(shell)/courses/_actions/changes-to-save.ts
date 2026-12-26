import 'server-only';
import type { UpdateCourseBody } from '@open-lms/contracts';
import { z } from 'zod';
import { fetchCourse } from '../../../../_api/courses';
import type { ApiFailure } from '../../../../_api/admin-call';
import type { Course } from '../../../../_api/course-shape';
import { contentIn, DETAILS, fieldsOf, isSame, isTidied, type Known } from '../_form/as-stored';
import { rulesOf, type FormValues } from '../_form/course-form';
import { taken } from '../_form/keep-parts';
import { linesOf } from '../_form/objectives';
import { MOST_UNANSWERED, seenFormOf } from '../_form/seen-form';
import { failureOf, type Failure } from './outcome';

/** What the form knows of the course it changes. */
interface Opened {
  values: FormValues;
  /** Its uploaded video. */
  videoId: string | null;
  /** When the course was last changed before the form opened with it. */
  updatedAt: string;
  /** Earlier saves that got no answer: each of them may have been stored. */
  unanswered: readonly FormValues[];
  /** Its uploaded picture before another was sent, when that got no answer. */
  coverBefore?: string | null;
}

export const openedWith = <Values extends z.ZodType>(values: Values) =>
  z.strictObject({
    values,
    videoId: z.guid().nullable(),
    updatedAt: z.string().max(40),
    unanswered: z.array(values).max(MOST_UNANSWERED),
    coverBefore: z.string().max(100).nullable().optional(),
  });

/** Nothing was saved since the form opened, but for its own picture whose answer was lost. */
const isAsOpened = (now: Course, { updatedAt, coverBefore }: Opened): boolean =>
  now.updatedAt === updatedAt ||
  (coverBefore !== undefined && (now.coverVersion ?? null) !== coverBefore);

/**
 * What the course had before this change, as far as the form can know. Fields of a save that got
 * no answer are looked up: they have what was sent then, or nothing at all was changed since.
 * Otherwise someone else was there, and the author decides. `readAt` is the course's own time then.
 */
async function knownNow(
  id: string,
  values: FormValues,
  opened: Opened,
): Promise<{ ok: true; was: Known; readAt?: string } | { ok: false; refusal: Failure }> {
  const { videoId } = opened;
  const unanswered = opened.unanswered.map((sent) => ({ values: sent, videoId }));
  const unsure = DETAILS.filter((field) => unanswered.some((sent) => !isSame(sent, opened, field)));
  if (unsure.length === 0) {
    return { ok: true, was: opened };
  }
  const now = await fetchCourse(id);
  if (!now.ok) {
    return { ok: false, refusal: failureOf(now) };
  }
  const { initial, file } = seenFormOf(now.data);
  const stored = { values: initial, videoId: file?.videoId ?? null };
  const own = [{ values, videoId }, ...unanswered];
  const mine = isAsOpened(now.data, opened) ? [...own, opened] : own;
  return unsure.every((field) => mine.some((one) => isSame(one, stored, field)))
    ? {
        ok: true,
        was: { videoId, values: { ...opened.values, ...taken(initial, unsure.flatMap(fieldsOf)) } },
        readAt: now.data.updatedAt,
      }
    : { ok: false, refusal: { kind: 'changed_meanwhile', now: seenFormOf(now.data) } };
}

/** Only the details that were changed on the form, each with what the course had before. */
function changesSince(
  { title, description, objectives, content, ...rest }: UpdateCourseBody,
  values: FormValues,
  known: Known,
): UpdateCourseBody {
  const details = { title, description, objectives, content };
  const before = known.values;
  const was = { ...before, objectives: linesOf(before.objectives), content: contentIn(known) };
  const now = { ...known, values };
  const changed = DETAILS.filter(
    (field) =>
      details[field] !== undefined && (!isSame(now, known, field) || isTidied(now, known, field)),
  );
  return {
    ...rest,
    ...taken(details, changed),
    ...(changed.length > 0 ? { was: taken(was, changed) } : {}),
  };
}

/**
 * Whether the lessons open in order: sent only when it was changed here, also in a save that got no
 * answer. It is not in `was`, as two people who both change a switch want the same.
 */
const orderToSave = ({ inOrder }: FormValues, { values, unanswered }: Opened) =>
  [values, ...unanswered].some((one) => one.inOrder !== inOrder) ? inOrder : undefined;

const isNothing = (body: UpdateCourseBody): boolean =>
  Object.values(body).every((value) => value === undefined);

/**
 * `changes` is null when there is nothing to send. `readAt`: when the course was last changed, if
 * it had to be read for this.
 */
export type ChangesToSave =
  { ok: true; changes: UpdateCourseBody | null; readAt?: string } | { ok: false; refusal: Failure };

/**
 * A field nobody touched on the form is left out, so it undoes nothing that someone else changed
 * meanwhile. Without `opened` the form is sent whole.
 */
export async function changesToSave(
  id: string,
  body: UpdateCourseBody,
  { values, opened }: { values: FormValues; opened?: Opened },
): Promise<ChangesToSave> {
  if (!opened) {
    return { ok: true, changes: body };
  }
  const known = await knownNow(id, values, opened);
  if (!known.ok) {
    return known;
  }
  const own = { ...body, inOrder: orderToSave(values, opened) };
  const changes = changesSince(own, values, known.was);
  return { ok: true, changes: isNothing(changes) ? null : changes, readAt: known.readAt };
}

/** A refusal that names fields is about someone else's change to them. */
export async function refusalOf(id: string, failure: ApiFailure): Promise<Failure> {
  if (failure.kind !== 'conflict' || !failure.paths) {
    return failureOf(failure);
  }
  const now = await fetchCourse(id);
  if (!now.ok && now.kind === 'not_found') {
    return failureOf(now);
  }
  if (now.ok && failure.paths.includes('content') && rulesOf(now.data).contentFixed) {
    // It became a package or a tool by now, which this form does not replace.
    return { kind: 'conflict' };
  }
  return { kind: 'changed_meanwhile', now: now.ok ? seenFormOf(now.data) : null };
}

/**
 * Why content must not be sent. A form that was opened before the course became a coach or got
 * a package still holds a link, and saving that would replace what the course opens now.
 */
export async function contentRefused(id: string): Promise<Failure | null> {
  const now = await fetchCourse(id);
  if (!now.ok) {
    return failureOf(now);
  }
  return rulesOf(now.data).contentFixed ? { kind: 'conflict' } : null;
}
