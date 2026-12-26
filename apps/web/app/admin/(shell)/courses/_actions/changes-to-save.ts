import 'server-only';
import type { UpdateCourseBody } from '@open-lms/contracts';
import { fetchCourse } from '../../../../_api/courses';
import type { ApiFailure } from '../../../../_api/admin-call';
import { valuesOf, type FormValues } from '../_form/course-form';
import { taken } from '../_form/keep-parts';
import { linesOf } from '../_form/objectives';
import { seenFormOf, type SeenForm } from '../_form/seen-form';
import { failureOf, type Failure } from './outcome';

/** Someone else changed the same field. `now`: the course as it is, or null when it was not read. */
export interface ChangedMeanwhile {
  kind: 'conflict';
  now: SeenForm | null;
}
type Refusal = Failure | ChangedMeanwhile;

/** What the form knows of the course it changes. */
interface Opened {
  values: FormValues;
  /** When the course was last changed before the form opened with it. */
  updatedAt: string;
  /** Earlier saves that got no answer: each of them may have been stored. */
  unanswered: readonly FormValues[];
}

// The category has a way of its own, `categoryToSave`: its new name is shown in place of the old.
const DETAILS = ['title', 'description', 'objectives'] as const;
type Detail = (typeof DETAILS)[number];

/** A field as it would be stored, so that spaces around it are no change. */
const plain = (values: FormValues, field: Detail): string =>
  field === 'objectives'
    ? linesOf(values.objectives).filter(Boolean).join('\n')
    : values[field].trim();
const isSame = (one: FormValues, other: FormValues, field: Detail): boolean =>
  plain(one, field) === plain(other, field);

/**
 * What the course had before this change, as far as the form can know. Fields of a save that got
 * no answer are looked up: they have what was sent then, or nothing at all was changed since.
 * Otherwise someone else was there, and the author decides.
 */
async function knownNow(
  id: string,
  values: FormValues,
  opened: Opened,
): Promise<{ ok: true; was: FormValues } | { ok: false; refusal: Refusal }> {
  const { unanswered } = opened;
  const unsure = DETAILS.filter((field) =>
    unanswered.some((sent) => !isSame(sent, opened.values, field)),
  );
  if (unsure.length === 0) {
    return { ok: true, was: opened.values };
  }
  const now = await fetchCourse(id);
  if (!now.ok) {
    return { ok: false, refusal: failureOf(now) };
  }
  const stored = valuesOf(now.data);
  const own = [values, ...unanswered];
  const mine = now.data.updatedAt === opened.updatedAt ? [...own, opened.values] : own;
  return unsure.every((field) => mine.some((one) => isSame(one, stored, field)))
    ? { ok: true, was: { ...opened.values, ...taken(stored, unsure) } }
    : { ok: false, refusal: { kind: 'conflict', now: seenFormOf(now.data) } };
}

/** Only the details that were changed on the form, each with what the course had before. */
function changesSince(
  { title, description, objectives, ...rest }: UpdateCourseBody,
  values: FormValues,
  known: FormValues,
): UpdateCourseBody {
  const details = { title, description, objectives };
  const was = { ...known, objectives: linesOf(known.objectives) };
  const changed = DETAILS.filter((field) => !isSame(values, known, field));
  return {
    ...rest,
    ...taken(details, changed),
    ...(changed.length > 0 ? { was: taken(was, changed) } : {}),
  };
}

const isNothing = (body: UpdateCourseBody): boolean =>
  Object.values(body).every((value) => value === undefined);

/** `changes` is null when there is nothing to send. */
export type ChangesToSave =
  { ok: true; changes: UpdateCourseBody | null } | { ok: false; refusal: Refusal };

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
  const changes = changesSince(body, values, known.was);
  return { ok: true, changes: isNothing(changes) ? null : changes };
}

/** A refusal that names fields is about someone else's change to them. */
export async function refusalOf(id: string, failure: ApiFailure): Promise<Refusal> {
  if (failure.kind !== 'conflict' || !failure.paths) {
    return failureOf(failure);
  }
  const now = await fetchCourse(id);
  if (!now.ok && now.kind === 'not_found') {
    return failureOf(now);
  }
  return { kind: 'conflict', now: now.ok ? seenFormOf(now.data) : null };
}
