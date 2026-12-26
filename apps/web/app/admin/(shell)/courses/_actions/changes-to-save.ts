import 'server-only';
import type { CourseWas, UpdateCourseBody } from '@open-lms/contracts';
import { z } from 'zod';
import { fetchCourse } from '../../../../_api/courses';
import type { ApiFailure } from '../../../../_api/admin-call';
import { CONTENT_FIELDS, secondsOf, valuesOf, type FormValues } from '../_form/course-form';
import { taken } from '../_form/keep-parts';
import { linesOf } from '../_form/objectives';
import { MOST_UNANSWERED, seenFormOf } from '../_form/seen-form';
import { failureOf, type Failure } from './outcome';

/** What the form knows of the course it changes. */
interface Opened {
  values: FormValues;
  /** When the course was last changed before the form opened with it. */
  updatedAt: string;
  /** Earlier saves that got no answer: each of them may have been stored. */
  unanswered: readonly FormValues[];
}

export const openedWith = <Values extends z.ZodType>(values: Values) =>
  z.strictObject({
    values,
    updatedAt: z.string().max(40),
    unanswered: z.array(values).max(MOST_UNANSWERED),
  });

// The category has a way of its own, `categoryToSave`: its new name is shown in place of the old.
const DETAILS = ['title', 'description', 'objectives', 'content'] as const;
type Detail = (typeof DETAILS)[number];

const fieldsOf = (detail: Detail): readonly (keyof FormValues)[] =>
  detail === 'content' ? CONTENT_FIELDS : [detail];

/** What the course opens, as one value. A video without an address is an uploaded file. */
function contentIn(values: FormValues): CourseWas['content'] {
  const url = values.url.trim();
  if (values.kind === 'link') {
    return url === '' ? null : { kind: 'link', url, completionRule: values.completionRule };
  }
  const video = { kind: 'video', completionPercent: Number(values.percent) } as const;
  return url === ''
    ? { ...video, durationSeconds: null }
    : { ...video, url, durationSeconds: secondsOf(values) };
}

/** A detail as it would be stored, so that spaces around it are no change. */
function plain(values: FormValues, detail: Detail): string {
  if (detail === 'content') {
    return JSON.stringify(contentIn(values));
  }
  return detail === 'objectives'
    ? linesOf(values.objectives).filter(Boolean).join('\n')
    : values[detail].trim();
}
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
): Promise<{ ok: true; was: FormValues } | { ok: false; refusal: Failure }> {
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
    ? { ok: true, was: { ...opened.values, ...taken(stored, unsure.flatMap(fieldsOf)) } }
    : { ok: false, refusal: { kind: 'changed_meanwhile', now: seenFormOf(now.data) } };
}

/** Only the details that were changed on the form, each with what the course had before. */
function changesSince(
  { title, description, objectives, content, ...rest }: UpdateCourseBody,
  values: FormValues,
  known: FormValues,
): UpdateCourseBody {
  const details = { title, description, objectives, content };
  const was = { ...known, objectives: linesOf(known.objectives), content: contentIn(known) };
  const changed = DETAILS.filter(
    (field) => details[field] !== undefined && !isSame(values, known, field),
  );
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
  { ok: true; changes: UpdateCourseBody | null } | { ok: false; refusal: Failure };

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
export async function refusalOf(id: string, failure: ApiFailure): Promise<Failure> {
  if (failure.kind !== 'conflict' || !failure.paths) {
    return failureOf(failure);
  }
  const now = await fetchCourse(id);
  if (!now.ok && now.kind === 'not_found') {
    return failureOf(now);
  }
  return { kind: 'changed_meanwhile', now: now.ok ? seenFormOf(now.data) : null };
}
