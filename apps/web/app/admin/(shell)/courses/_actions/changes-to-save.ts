import 'server-only';
import type { CourseWas, UpdateCourseBody } from '@open-lms/contracts';
import { z } from 'zod';
import { fetchCourse } from '../../../../_api/courses';
import type { ApiFailure } from '../../../../_api/admin-call';
import type { Course } from '../../../../_api/course-shape';
import { contentIn, DETAILS, fieldsOf, isSame, isTidied, type Known } from '../_form/as-stored';
import { rulesOf, type FormValues } from '../_form/course-form';
import { taken } from '../_form/keep-parts';
import { linesOf } from '../_form/objectives';
import { MOST_UNANSWERED, seenFormOf } from '../_form/seen-form';
import { hasLostPicture, type MaybePictured } from './lost-picture';
import { failureOf, type Failure } from './outcome';

/** What the form knows of the course it changes. */
interface Opened extends MaybePictured {
  values: FormValues;
  /** Its uploaded video. */
  videoId: string | null;
  /** Its uploaded picture. Left out: not known, as one of its own may be stored by now. */
  coverVersion?: string | null;
  /** When the course was last changed before the form opened with it. */
  updatedAt: string;
  /** Earlier saves that got no answer: each of them may have been stored. */
  unanswered: readonly FormValues[];
}

export const openedWith = <Values extends z.ZodType>(values: Values) =>
  z.strictObject({
    values,
    videoId: z.guid().nullable(),
    updatedAt: z.string().max(40),
    unanswered: z.array(values).max(MOST_UNANSWERED),
    coverBefore: z.string().max(100).nullable().optional(),
    coverVersion: z.guid().nullable().optional(),
  });

/** Nothing was saved since the form opened, but for its own picture whose answer was lost. */
const isAsOpened = (now: Course, opened: Opened): boolean =>
  now.updatedAt === opened.updatedAt || hasLostPicture(now, opened);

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

interface Shown {
  shownCategory?: string;
  opened: Pick<Opened, 'coverVersion'>;
}

/** What the course had in place of a chosen category or photo. Not known: it is not compared. */
const chosenOver = (
  { category, coverPhoto }: UpdateCourseBody,
  { shownCategory, opened: { coverVersion } }: Shown,
): CourseWas => ({
  ...(category === undefined || shownCategory === undefined
    ? {}
    : { category: shownCategory || null }),
  ...(coverPhoto && coverVersion !== undefined ? { coverVersion } : {}),
});

/** Only the details that were changed on the form, each with what the course had before. */
function changesSince(
  { title, description, objectives, content, ...rest }: UpdateCourseBody,
  values: FormValues,
  known: Known,
  shown: Shown,
): UpdateCourseBody {
  const details = { title, description, objectives, content };
  const before = known.values;
  const was = { ...before, objectives: linesOf(before.objectives), content: contentIn(known) };
  const now = { ...known, values };
  const changed = DETAILS.filter(
    (field) =>
      details[field] !== undefined && (!isSame(now, known, field) || isTidied(now, known, field)),
  );
  const seen = { ...taken(was, changed), ...chosenOver(rest, shown) };
  return {
    ...rest,
    ...taken(details, changed),
    ...(Object.keys(seen).length > 0 ? { was: seen } : {}),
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
  {
    values,
    opened,
    shownCategory,
  }: { values: FormValues; opened?: Opened; shownCategory?: string },
): Promise<ChangesToSave> {
  if (!opened) {
    return { ok: true, changes: body };
  }
  const known = await knownNow(id, values, opened);
  if (!known.ok) {
    return known;
  }
  const own = { ...body, inOrder: orderToSave(values, opened) };
  const changes = changesSince(own, values, known.was, { shownCategory, opened });
  return { ok: true, changes: isNothing(changes) ? null : changes, readAt: known.readAt };
}

/** What someone else's change to those fields comes to, from the course as it is now. */
function changedTo(now: Course, paths: readonly string[]): Failure {
  if (paths.includes('content') && rulesOf(now).contentFixed) {
    // It became a package or a tool by now, which this form does not replace.
    return { kind: 'conflict' };
  }
  return paths.every((path) => path === 'category')
    ? { kind: 'category_moved', category: now.category ?? '' }
    : { kind: 'changed_meanwhile', now: seenFormOf(now) };
}

/** A refusal that names fields is about someone else's change to them. */
export async function refusalOf(id: string, failure: ApiFailure): Promise<Failure> {
  if (failure.kind !== 'conflict' || !failure.paths) {
    return failureOf(failure);
  }
  const now = await fetchCourse(id);
  if (now.ok) {
    return changedTo(now.data, failure.paths);
  }
  return now.kind === 'not_found' ? failureOf(now) : { kind: 'changed_meanwhile', now: null };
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
