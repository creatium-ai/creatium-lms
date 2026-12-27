import 'server-only';
import { CourseParams, CoverPhoto, PictureBody, type UpdateCourseBody } from '@open-lms/contracts';
import { z } from 'zod';
import { fetchCourse, setCoursePublished, updateCourse } from '../../../../_api/courses';
import { saveCoursePicture } from '../../../../_api/course-pictures';
import { stateOf, type CourseState } from '../_course/model';
import { loadedPictureOf } from '../_cover/picture';
import { checkForm, type FieldErrors, type FormValues } from '../_form/course-form';
import { categoryToSave } from './category-to-save';
import { changesToSave, contentRefused, openedWith, refusalOf } from './changes-to-save';
import { BROKEN, done, refusedFor, Text, Values } from './form-input';
import { failureOf, type Failure } from './outcome';

export { addCourse, addToolCourse } from './add-course';

export type SaveResult =
  | { kind: 'saved'; id: string; updatedAt?: string }
  | { kind: 'invalid'; errors: FieldErrors }
  | Failure;

export type PublishResult = { kind: 'done'; state: CourseState } | Failure;

const Rules = z.strictObject({
  needsLength: z.boolean().optional(),
  contentOptional: z.boolean().optional(),
  keepsFile: z.boolean().optional(),
  contentFixed: z.boolean().optional(),
});
const SaveInput = z.strictObject({
  values: Values,
  rules: Rules,
  shownPhoto: CoverPhoto.optional(),
  shownCategory: Text.optional(),
  /** Set when an earlier save of another category got no answer. */
  unansweredSince: Text.optional(),
  /** What the form knows of the course. Left out, its other details are saved whole. */
  opened: openedWith(Values).optional(),
});
/**
 * The photo to store: the chosen one, else the one the page showed. That one is stored only while
 * the course has no picture: somebody may have added one since the page was opened, and storing a
 * photo deletes it.
 */
async function photoToSave(
  id: string,
  { values, shownPhoto }: z.infer<typeof SaveInput>,
): Promise<CoverPhoto | undefined> {
  if (values.coverPhoto || !shownPhoto) {
    return values.coverPhoto || undefined;
  }
  const now = await fetchCourse(id);
  const isBare = now.ok && !now.data.coverPhoto && loadedPictureOf(now.data) === null;
  return isBare ? shownPhoto : undefined;
}

/**
 * Saves what is new in `body`, if anything is. When an earlier save had stored all of it, the form
 * learns when: it would take that change for someone else's otherwise.
 */
async function send(
  courseId: string,
  body: UpdateCourseBody,
  given: z.infer<typeof SaveInput>,
  readAt?: string,
): Promise<SaveResult> {
  const asked = await changesToSave(courseId, body, given);
  if (!asked.ok) {
    return asked.refusal;
  }
  const answer = asked.changes && (await updateCourse(courseId, asked.changes));
  if (answer === null || answer.ok) {
    return done(courseId, answer?.data.updatedAt ?? asked.readAt ?? readAt);
  }
  return answer.kind === 'invalid' ? refusedFor(answer.paths) : refusalOf(courseId, answer);
}

/**
 * Changes a course's details and content. A refusal (409) means people started it, so
 * its kind is fixed, or that it was published meanwhile and now needs its video's length.
 */
export async function changeCourse(id: unknown, input: unknown): Promise<SaveResult> {
  const params = CourseParams.safeParse({ courseId: id });
  const given = SaveInput.safeParse(input);
  if (!params.success || !given.success) {
    return BROKEN;
  }
  const checked = checkForm(given.data.values as FormValues, given.data.rules);
  if (!checked.ok) {
    return { kind: 'invalid', errors: checked.errors };
  }
  const { title, description, objectives, content, inOrder } = checked.body;
  const { courseId } = params.data;
  const refused = content === undefined ? null : await contentRefused(courseId);
  if (refused) {
    return refused;
  }
  const category = await categoryToSave(courseId, given.data);
  if (!category.ok) {
    return category.failure;
  }
  const coverPhoto = await photoToSave(courseId, given.data);
  const details = { title, description, objectives, category: category.category, inOrder };
  return send(courseId, { ...details, content, coverPhoto }, given.data, category.readAt);
}

/** Sets the person's own picture for a course that is there. */
export async function sendPicture(id: unknown, input: unknown): Promise<SaveResult> {
  const params = CourseParams.safeParse({ courseId: id });
  const picture = PictureBody.safeParse(input);
  if (!params.success || !picture.success) {
    return BROKEN;
  }
  const answer = await saveCoursePicture(params.data.courseId, picture.data);
  if (!answer.ok && answer.kind === 'conflict' && answer.companyLimit) {
    return { kind: 'no_picture', why: answer.companyLimit.message };
  }
  return answer.ok ? done(answer.data.id) : failureOf(answer);
}

/** Publishes or unpublishes. Unpublishing keeps what learners did. */
export async function publishCourse(id: unknown, published: unknown): Promise<PublishResult> {
  const params = CourseParams.safeParse({ courseId: id });
  if (!params.success || typeof published !== 'boolean') {
    return BROKEN;
  }
  const answer = await setCoursePublished(params.data.courseId, published);
  if (!answer.ok) {
    return failureOf(answer);
  }
  done(answer.data.id);
  return { kind: 'done', state: stateOf(answer.data) };
}
