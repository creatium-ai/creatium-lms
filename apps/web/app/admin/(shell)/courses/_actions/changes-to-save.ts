import 'server-only';
import type { CourseWas, UpdateCourseBody } from '@open-lms/contracts';
import { z } from 'zod';
import { fetchCourse } from '../../../../_api/courses';
import type { ApiFailure } from '../../../../_api/admin-call';
import { CONTENT_FIELDS, rulesOf, type FormValues } from '../_form/course-form';
import { taken } from '../_form/keep-parts';
import { secondsOf } from '../_form/length';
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
}

export const openedWith = <Values extends z.ZodType>(values: Values) =>
  z.strictObject({
    values,
    videoId: z.guid().nullable(),
    updatedAt: z.string().max(40),
    unanswered: z.array(values).max(MOST_UNANSWERED),
  });

// The category has a way of its own, `categoryToSave`: its new name is shown in place of the old.
const DETAILS = ['title', 'description', 'objectives', 'content'] as const;
type Detail = (typeof DETAILS)[number];

const fieldsOf = (detail: Detail): readonly (keyof FormValues)[] =>
  detail === 'content' ? CONTENT_FIELDS : [detail];

/** The values of a form, and the uploaded video the course had with them. */
type Known = Pick<Opened, 'values' | 'videoId'>;

/** What the course opens, as one value. A video without an address is an uploaded file. */
function contentIn({ values, videoId }: Known): CourseWas['content'] {
  const url = values.url.trim();
  if (values.kind === 'link') {
    return url === '' ? null : { kind: 'link', url, completionRule: values.completionRule };
  }
  const video = { kind: 'video', completionPercent: Number(values.percent) } as const;
  return url === ''
    ? { ...video, durationSeconds: null, ...(videoId ? { videoId } : {}) }
    : { ...video, url, durationSeconds: secondsOf(values) };
}

/** A detail as it would be stored, so that spaces around it are no change. */
function plain(known: Known, detail: Detail): string {
  const { values } = known;
  if (detail === 'content') {
    return JSON.stringify(contentIn(known));
  }
  return detail === 'objectives'
    ? linesOf(values.objectives).filter(Boolean).join('\n')
    : values[detail].trim();
}
const isSame = (one: Known, other: Known, field: Detail): boolean =>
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
): Promise<{ ok: true; was: Known } | { ok: false; refusal: Failure }> {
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
  const mine = now.data.updatedAt === opened.updatedAt ? [...own, opened] : own;
  return unsure.every((field) => mine.some((one) => isSame(one, stored, field)))
    ? {
        ok: true,
        was: { videoId, values: { ...opened.values, ...taken(initial, unsure.flatMap(fieldsOf)) } },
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
    (field) => details[field] !== undefined && !isSame(now, known, field),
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
  const own = { ...body, inOrder: orderToSave(values, opened) };
  const changes = changesSince(own, values, known.was);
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
  if (now.ok && failure.paths.includes('content') && rulesOf(now.data).contentFixed) {
    // It became a package or a tool by now, which this form does not replace.
    return { kind: 'conflict' };
  }
  return { kind: 'changed_meanwhile', now: now.ok ? seenFormOf(now.data) : null };
}
