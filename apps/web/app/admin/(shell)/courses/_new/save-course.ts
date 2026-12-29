import type { PictureBody } from '@open-lms/contracts';
import type { CourseModules } from '../../../../_api/course-shape';
import {
  addCourseAction,
  changeCourseAction,
  findUnansweredAction,
  readModulesAction,
  saveModulesAction,
  sendPictureAction,
} from '../_actions/actions';
import type { SaveResult } from '../_actions/change';
import type { FoundResult } from '../_actions/modules';
import type { Failure } from '../_actions/outcome';
import { withPhoto } from '../_cover/picture';
import { changeOfMet, shownOfMet } from '../_form/course-met';
import type { FieldErrors, FormValues } from '../_form/course-form';
import type { SeenForm } from '../_form/seen-form';
import type { TheirChanges } from '../_form/their-changes';
import { asNew, editOf, isStored, type Edit } from '../_modules/edit';
import type { Clashes } from '../_modules/merge';
import { saveEdit } from '../_modules/save-edit';
import { keyedTry } from './kept-course';
import type { KeptCourseState } from './useKeptCourse';
import type { NewCourseState } from './useNewCourse';

export interface CourseToSave extends Omit<KeptCourseState, 'restored' | 'startAgain' | 'forget'> {
  values: FormValues;
  set: NewCourseState['set'];
  edit: Edit;
  /** Learners see what is saved right away, as someone else published the course. */
  isLive: boolean;
  /** The person's own picture. Null: a photo of ours, which goes with the details. */
  picture: PictureBody | null;
  /** The upload is reserved even while saving a package's preliminary draft. */
  picturePending: boolean;
  /** The course of an earlier try that somebody else has changed, once one was found. */
  met: { current: SeenForm | null };
}

export type CourseEnd =
  | { kind: 'saved'; id: string; modules: CourseModules | null }
  | { kind: 'invalid'; errors: FieldErrors }
  /** Someone else changed the course in between. Nothing of this side is lost, or saved yet. */
  | { kind: 'merged'; clashes: Clashes }
  /** The course of an earlier try was changed by somebody else: it is shown, and not saved. */
  | { kind: 'met'; theirs: TheirChanges; published?: true }
  /** `made`: the course is there, and only what is in it is not saved. */
  | { kind: 'refused'; failure: Failure; made: boolean };

const LOST = { kind: 'unreachable' } as const;
/** The course has its name and description here. What it opens is in its modules. */
const RULES = { contentOptional: true, contentFixed: true } as const;

const isRefusal = ({ kind }: SaveResult): boolean =>
  ['invalid', 'conflict', 'forbidden', 'signed_out'].includes(kind);

/** `isSaved`: its details are as the form says. */
type Made = { id: string; isSaved: boolean } | Exclude<SaveResult, { kind: 'saved' }>;

/** Puts what somebody else has made of the course into the wizard, to be looked over. */
function meet(course: CourseToSave, now: SeenForm): CourseEnd {
  const theirs = shownOfMet(course.values, now, course.picturePending);
  course.met.current = now;
  course.markMade(now.course.id);
  course.set(theirs.values);
  return { kind: 'met', theirs, published: now.published };
}

/** The try is kept before it is sent: without an answer it may have arrived all the same. */
function sendTry(course: CourseToSave): Promise<SaveResult> {
  const { values, picturePending } = course;
  // The API must leave the cover alone when the person's own picture is on its way.
  const sent = picturePending ? withPhoto(values, values.title) : values;
  const { key, earlier } = course.markSent(sent);
  const request = picturePending
    ? addCourseAction(sent, key, earlier, true)
    : addCourseAction(sent, key, earlier);
  return request.catch((): SaveResult => LOST);
}

/** The course of an earlier try was deleted since: the next one starts anew. */
function startAnew(course: CourseToSave): void {
  course.met.current = null;
  course.markMade(null);
  if (course.courseId !== null) {
    course.markEdit(asNew(course.edit));
  }
}

/**
 * The course to put the modules in: the one from an earlier try, or a new one. A try sent again
 * carries the same key, so no second course is made.
 */
async function makeCourse(course: CourseToSave): Promise<Made> {
  const { courseId, sent, met } = course;
  // A course that was met is changed from what was shown of it. Any other is asked for again under
  // its key, so it is compared with what was sent before anything is saved on it.
  if (courseId !== null && (met.current !== null || !keyedTry(sent))) {
    return { id: courseId, isSaved: false };
  }
  if (sent && 'at' in sent) {
    const found = await findUnansweredAction(sent.title, Date.now() - sent.at).catch(
      (): FoundResult => LOST,
    );
    if (found.kind !== 'found') {
      return found;
    }
    if (found.id !== null) {
      course.markMade(found.id);
      return { id: found.id, isSaved: false };
    }
  }
  return createOrRetry(course);
}

async function createOrRetry(course: CourseToSave): Promise<Made> {
  const result = await sendTry(course);
  if (result.kind === 'saved') {
    course.markMade(result.id);
    return { id: result.id, isSaved: true };
  }
  if (result.kind === 'gone') {
    startAnew(course);
  } else if (isRefusal(result)) {
    course.markRefused();
  }
  return result;
}

/** What the page now takes as shown of a met course: what it has just saved. */
function keepSeen(course: CourseToSave, met: SeenForm, updatedAt = met.course.updatedAt): void {
  const coverVersion =
    course.values.coverPhoto && !course.picturePending ? null : met.course.coverVersion;
  const seen = { ...met.course, updatedAt, coverVersion };
  course.met.current = { ...met, course: seen, initial: course.values };
}

function detailsOf({ values, picturePending }: CourseToSave, met: SeenForm | null) {
  const typed = picturePending ? { ...values, coverPhoto: '' } : values;
  return met
    ? { ...changeOfMet(typed, met), rules: RULES }
    : { values: picturePending ? typed : withPhoto(typed, typed.title), rules: RULES };
}

/** The details of a course that was met, or made before there was a key, as the form says now. */
async function saveDetails(id: string, course: CourseToSave): Promise<CourseEnd | null> {
  const met = course.met.current;
  if (keyedTry(course.sent)) {
    course.markSent(course.values);
  }
  const input = detailsOf(course, met);
  const result = await changeCourseAction(id, input).catch((): SaveResult => LOST);
  if (result.kind === 'saved') {
    if (met) {
      keepSeen(course, met, result.updatedAt);
    }
    return null;
  }
  if (result.kind === 'changed_meanwhile' && result.now) {
    return meet(course, result.now);
  }
  if (result.kind === 'invalid') {
    return result;
  }
  // Nothing is known of what is stored now: the next try reads it again and compares.
  course.met.current = null;
  if (result.kind === 'gone') {
    startAnew(course);
    return { kind: 'refused', failure: result, made: false };
  }
  const failure = result.kind === 'changed_meanwhile' ? LOST : result;
  return { kind: 'refused', failure, made: true };
}

async function saveContent(id: string, course: CourseToSave): Promise<CourseEnd> {
  const end = await saveEdit({
    courseId: id,
    edit: course.edit,
    isLive: course.isLive,
    onSend: course.markEdit,
    read: readModulesAction,
    save: saveModulesAction,
  });
  if (end.kind === 'saved') {
    return { kind: 'saved', id, modules: end.modules };
  }
  course.markEdit(end.edit);
  return end.kind === 'merged'
    ? { kind: 'merged', clashes: end.clashes }
    : { kind: 'refused', failure: end.failure, made: true };
}

type Saved = Extract<CourseEnd, { kind: 'saved' }>;

/** Last, so that everything else is there if only the picture is refused. */
async function savePicture(end: Saved, course: CourseToSave): Promise<CourseEnd> {
  if (course.picture === null) {
    return end;
  }
  const coverVersion = course.met.current?.course.coverVersion;
  const picture = coverVersion ? { ...course.picture, coverVersion } : course.picture;
  const result = await sendPictureAction(end.id, picture).catch((): SaveResult => LOST);
  if (result.kind === 'saved') {
    return end;
  }
  if (end.modules) {
    course.markEdit(editOf(end.modules));
  }
  if (result.kind === 'changed_meanwhile' && result.now) {
    return meet(course, result.now);
  }
  const failure = result.kind === 'no_picture' ? result : ({ kind: 'no_picture' } as const);
  return { kind: 'refused', failure, made: true };
}

/** How the whole save ends when there is no course to go on with. */
function notMade(course: CourseToSave, result: Exclude<Made, { id: string }>): CourseEnd {
  if (result.kind === 'changed_meanwhile' && result.now) {
    return meet(course, result.now);
  }
  if (result.kind === 'invalid') {
    return result;
  }
  const isThere = course.courseId !== null && result.kind !== 'gone';
  return { kind: 'refused', failure: result, made: isThere };
}

/**
 * Makes the course, then puts its modules in. After a failure it goes on where it stopped, with
 * the same course: trying again never makes a second one.
 */
export async function saveCourse(course: CourseToSave, hasContent: boolean): Promise<CourseEnd> {
  const made = await makeCourse(course);
  if (!('id' in made)) {
    return notMade(course, made);
  }
  const refused = made.isSaved ? null : await saveDetails(made.id, course);
  if (refused) {
    return refused;
  }
  const end: CourseEnd =
    hasContent && !isStored(course.edit)
      ? await saveContent(made.id, course)
      : { kind: 'saved', id: made.id, modules: null };
  return end.kind === 'saved' ? savePicture(end, course) : end;
}
