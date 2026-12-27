import 'server-only';
import {
  CourseParams,
  CoverPhoto,
  LinkCompletionRule,
  LtiToolParams,
  PictureBody,
  PublishCourseBody,
  type UpdateCourseBody,
} from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import {
  createCourse,
  createToolCourse,
  fetchCourse,
  setCoursePublished,
  updateCourse,
} from '../../../../_api/courses';
import { saveCoursePicture } from '../../../../_api/course-pictures';
import { coursePath, stateOf, type CourseState } from '../_course/model';
import { defaultPhotoOf, loadedPictureOf } from '../_cover/picture';
import {
  checkForm,
  errorsOfPaths,
  FORM_KINDS,
  type FieldErrors,
  type FormValues,
} from '../_form/course-form';
import { COURSES_PATH } from '../_list/list-state';
import { categoryToSave } from './category-to-save';
import { changesToSave, contentRefused, openedWith, refusalOf } from './changes-to-save';
import { failureOf, type Failure } from './outcome';

export type SaveResult =
  | { kind: 'saved'; id: string; updatedAt?: string }
  | { kind: 'invalid'; errors: FieldErrors }
  | Failure;

export type PublishResult =
  | { kind: 'done'; state: CourseState }
  /** The lessons are not the ones that were looked at. Nothing was published. */
  | { kind: 'modules_changed' }
  | Failure;

const Text = z.string().max(20_000);
// A server action can be called with anything, so what arrives is read like any other input.
const Values = z.strictObject({
  title: Text,
  description: Text,
  objectives: Text,
  category: Text,
  coverPhoto: CoverPhoto.or(z.literal('')),
  url: Text,
  kind: z.enum(FORM_KINDS),
  completionRule: LinkCompletionRule,
  minutes: Text,
  seconds: Text,
  percent: Text,
  inOrder: z.boolean().optional(),
});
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
const BROKEN = { kind: 'failed', requestId: null } as const;

/** The fields that were refused. An older API that does not know `was` refuses the body as a whole. */
const refusedFor = (paths: readonly string[]): SaveResult =>
  paths.includes('body') ? BROKEN : { kind: 'invalid', errors: errorsOfPaths(paths) };

/**
 * The photo a new course starts with, also when nobody chose one: stored, so that a new name does
 * not change its picture later.
 */
const photoFor = ({ coverPhoto, title }: z.infer<typeof Values>): CoverPhoto | undefined =>
  coverPhoto || defaultPhotoOf(title)?.name;

function done(id: string, updatedAt?: string): SaveResult {
  revalidatePath(COURSES_PATH);
  revalidatePath(coursePath(id));
  return { kind: 'saved', id, updatedAt };
}

/** Creates a course from the form, as a draft. It may have nothing to open yet. */
export async function addCourse(input: unknown): Promise<SaveResult> {
  const values = Values.safeParse(input);
  if (!values.success) {
    return BROKEN;
  }
  const checked = checkForm(values.data, { contentOptional: true });
  if (!checked.ok) {
    return { kind: 'invalid', errors: checked.errors };
  }
  const answer = await createCourse({ ...checked.body, coverPhoto: photoFor(values.data) });
  if (answer.ok) {
    return done(answer.data.id);
  }
  return answer.kind === 'invalid' ? refusedFor(answer.paths) : failureOf(answer);
}

/** Creates a course that opens an outside tool, as a draft. A tool that is gone is a `conflict`. */
export async function addToolCourse(input: unknown, tool: unknown): Promise<SaveResult> {
  const values = Values.safeParse(input);
  const params = LtiToolParams.safeParse({ toolId: tool });
  if (!values.success || !params.success) {
    return BROKEN;
  }
  const checked = checkForm(values.data, { contentFixed: true });
  if (!checked.ok) {
    return { kind: 'invalid', errors: checked.errors };
  }
  const content = { kind: 'lti', toolId: params.data.toolId } as const;
  const answer = await createToolCourse({
    ...checked.body,
    content,
    coverPhoto: photoFor(values.data),
  });
  if (answer.ok) {
    return done(answer.data.id);
  }
  if (answer.kind === 'tools_off') {
    return { kind: answer.kind, title: null };
  }
  if (answer.kind !== 'invalid') {
    return failureOf(answer);
  }
  return answer.paths.some((path) => path.includes('content'))
    ? { kind: 'conflict' }
    : refusedFor(answer.paths);
}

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

/**
 * Publishes what was `seen`, as the revision of its modules, or unpublishes. Unpublishing keeps
 * what learners did.
 */
export async function publishCourse(
  id: unknown,
  published: unknown,
  seen?: unknown,
): Promise<PublishResult> {
  const params = CourseParams.safeParse({ courseId: id });
  const body = PublishCourseBody.safeParse({ revision: seen });
  if (!params.success || !body.success || typeof published !== 'boolean') {
    return BROKEN;
  }
  const answer = await setCoursePublished(params.data.courseId, published, body.data.revision);
  if (!answer.ok) {
    return answer.kind === 'modules_changed' ? { kind: answer.kind } : failureOf(answer);
  }
  done(answer.data.id);
  return { kind: 'done', state: stateOf(answer.data) };
}
