import 'server-only';
import { LtiInput } from '@open-lms/contracts';
import { z } from 'zod';
import { createCourse, createToolCourse } from '../../../../_api/courses';
import type { Course } from '../../../../_api/course-shape';
import { checkForm, rulesToSave, type FormValues } from '../_form/course-form';
import { changeOfMet } from '../_form/course-met';
import { seenFormOf } from '../_form/seen-form';
import { isAsForm, isAsSent, photoFor } from '../_form/sent-course';
import { MOST_TRIES } from '../_library/tries';
import { CHANGE_COPY } from '../_tool/change-copy';
import { changeCourse, type SaveResult } from './change';
import { BROKEN, done, Values } from './form-input';
import { expiredChoice, failureOf } from './outcome';
import { atFields } from './refused-save';

const TryKey = z.guid().optional();
/** Forms that the page sent under the same key before this one. */
const Earlier = z.array(Values).max(MOST_TRIES).default([]);
const Sent = z.object({
  values: Values,
  key: TryKey,
  earlier: Earlier,
  picturePending: z.boolean().default(false),
  wasPublished: z.boolean().default(false),
});

/** Automatic artwork may replace only the stock photo the form chose on its own. */
function coverOf(values: z.infer<typeof Values>) {
  return {
    coverPhoto: photoFor(values),
    ...(values.coverPhoto ? {} : { coverIsDefault: true }),
  };
}

/**
 * Puts the words of the form on the course that an earlier try made, as a change that is checked
 * against what the course has. A picture of its own stays where no photo was chosen.
 */
async function saveOver(
  course: Course,
  values: z.infer<typeof Values>,
  picturePending: boolean,
): Promise<SaveResult> {
  const now = seenFormOf(course);
  const hasOwnPicture = !values.coverPhoto && Boolean(course.coverVersion);
  const typed = {
    ...values,
    coverPhoto: picturePending || hasOwnPicture ? '' : (photoFor(values) ?? ''),
  };
  const isOfLessons = course.moduleCounts !== undefined && values.url.trim() === '';
  const asked = { contentOptional: true, contentFixed: isOfLessons };
  const rules = rulesToSave(asked, [now.initial], values as FormValues);
  const result = await changeCourse(course.id, {
    ...changeOfMet(typed, now),
    rules,
    wasPublished: course.published,
  });
  // Refused, and what is there could not be read: nothing is known of it, so a next try asks again.
  const isUnread = result.kind === 'changed_meanwhile' && !result.now;
  return isUnread ? { kind: 'unreachable' } : result;
}

/** A picture cannot go onto a recovered live course before the author confirms it. */
function matchesConfirmed(
  values: z.infer<typeof Values>,
  course: Course,
  { picturePending, wasPublished }: z.infer<typeof Sent>,
): boolean {
  return (!course.published || !picturePending || wasPublished) && isAsForm(values, course);
}

/** The course is there: from this request, or from an earlier one, which writes nothing again. */
async function addedAs(course: Course, sent: z.infer<typeof Sent>): Promise<SaveResult> {
  const { values, earlier, picturePending } = sent;
  const typed = picturePending ? { ...values, coverPhoto: '' as const } : values;
  const changed = { kind: 'changed_meanwhile', now: seenFormOf(course) } as const;
  if (matchesConfirmed(typed, course, sent)) {
    return done(course.id);
  }
  if (course.published || (typed.coverPhoto && course.coverVersion)) {
    return changed;
  }
  // As this page sent it before: only the words here were changed since.
  const same = picturePending ? isAsForm : isAsSent;
  return earlier.some((said) =>
    same((picturePending ? { ...said, coverPhoto: '' } : said) as FormValues, course),
  )
    ? saveOver(course, values, picturePending)
    : changed;
}

/** Creates a course from the form, as a draft. It may have nothing to open yet. */
export async function addCourse(
  input: unknown,
  sentKey?: unknown,
  before?: unknown,
  pending?: unknown,
  wasPublished?: unknown,
): Promise<SaveResult> {
  const sent = Sent.safeParse({
    values: input,
    key: sentKey,
    earlier: before,
    picturePending: pending,
    wasPublished,
  });
  if (!sent.success) {
    return BROKEN;
  }
  const { values, key, picturePending } = sent.data;
  const checked = checkForm(values, { contentOptional: true });
  if (!checked.ok) {
    return { kind: 'invalid', errors: checked.errors };
  }
  const cover = picturePending ? { coverPhoto: photoFor(values) } : coverOf(values);
  const body = { ...checked.body, ...cover };
  const answer = await createCourse(key ? { ...body, key } : body);
  if (answer.ok) {
    return key === undefined ? done(answer.data.id) : addedAs(answer.data, sent.data);
  }
  // The limit of categories is a conflict too, so it is looked at first.
  const atField = atFields(answer);
  if (atField) {
    return atField;
  }
  // The only other conflict of a course sent with a key: the one it made has been deleted.
  return key && answer.kind === 'conflict' ? { kind: 'gone' } : failureOf(answer);
}

/** Creates a course that opens an outside tool, as a draft. A tool that is gone is a `conflict`. */
export async function addToolCourse(input: unknown, tool: unknown): Promise<SaveResult> {
  const values = Values.safeParse(input);
  const params = LtiInput.safeParse(
    typeof tool === 'string' ? { kind: 'lti', toolId: tool } : tool,
  );
  if (!values.success || !params.success) {
    return BROKEN;
  }
  const checked = checkForm(values.data, { contentFixed: true });
  if (!checked.ok) {
    return { kind: 'invalid', errors: checked.errors };
  }
  const answer = await createToolCourse({
    ...checked.body,
    content: params.data,
    ...coverOf(values.data),
  });
  if (answer.ok) {
    return done(answer.data.id);
  }
  if (answer.kind === 'tools_off') {
    return { kind: answer.kind, title: null };
  }
  return refusedCreation(answer);
}

function refusedCreation(answer: Parameters<typeof failureOf>[0]): SaveResult {
  if (expiredChoice(answer)) {
    return { kind: 'choice_expired' };
  }
  if (answer.kind === 'invalid' && answer.paths.some((path) => path.endsWith('content.url'))) {
    return { kind: 'invalid', errors: { url: CHANGE_COPY.urlWrong } };
  }
  return answer.kind === 'invalid' && answer.paths.some((path) => path.includes('content'))
    ? { kind: 'conflict' }
    : (atFields(answer) ?? failureOf(answer));
}
