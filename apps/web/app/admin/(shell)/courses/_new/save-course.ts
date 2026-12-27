import type { PictureBody } from '@open-lms/contracts';
import type { CourseModules } from '../../../../_api/course-shape';
import {
  addCourseAction,
  changeCourseAction,
  readModulesAction,
  saveModulesAction,
  sendPictureAction,
} from '../_actions/actions';
import type { SaveResult } from '../_actions/change';
import type { Failure } from '../_actions/outcome';
import { withPhoto } from '../_cover/picture';
import { changeOfMet, shownOfMet } from '../_form/course-met';
import type { FieldErrors, FormValues } from '../_form/course-form';
import type { SeenForm } from '../_form/seen-form';
import type { TheirChanges } from '../_form/their-changes';
import { asNew, editOf, isStored, type Edit } from '../_modules/edit';
import type { Clashes } from '../_modules/merge';
import { saveEdit } from '../_modules/save-edit';
import type { KeptCourseState } from './useKeptCourse';
import type { NewCourseState } from './useNewCourse';

export interface CourseToSave extends Omit<KeptCourseState, 'restored' | 'startAgain' | 'forget'> {
  values: FormValues;
  set: NewCourseState['set'];
  edit: Edit;
  /** The person's own picture. Null: a photo of ours, which goes with the details. */
  picture: PictureBody | null;
  /** The course of an earlier try that somebody else has changed, once one was found. */
  met: { current: SeenForm | null };
}

export type CourseEnd =
  | { kind: 'saved'; id: string; modules: CourseModules | null }
  | { kind: 'invalid'; errors: FieldErrors }
  /** Someone else changed the course in between. Nothing of this side is lost, or saved yet. */
  | { kind: 'merged'; clashes: Clashes }
  /** The course of an earlier try was changed by somebody else: it is shown, and not saved. */
  | { kind: 'met'; theirs: TheirChanges }
  /** `made`: the course is there, and only what is in it is not saved. */
  | { kind: 'refused'; failure: Failure; made: boolean };

const LOST = { kind: 'unreachable' } as const;
/** The course has its name and description here. What it opens is in its modules. */
const RULES = { contentOptional: true, contentFixed: true } as const;

const isRefusal = ({ kind }: SaveResult): boolean =>
  ['invalid', 'conflict', 'forbidden', 'signed_out'].includes(kind);

type Made = { id: string; isNew: boolean } | Exclude<SaveResult, { kind: 'saved' }>;

/** Puts what somebody else has made of the course into the wizard, to be looked over. */
function meet(course: CourseToSave, now: SeenForm): CourseEnd {
  const theirs = shownOfMet(course.values, now);
  course.met.current = now;
  course.markMade(now.course.id);
  course.set(theirs.values);
  return { kind: 'met', theirs };
}

/**
 * The course to put the modules in: the one from an earlier try, or a new one. A try sent again
 * carries the same key, so no second course is made.
 */
async function makeCourse(course: CourseToSave): Promise<Made> {
  if (course.courseId !== null) {
    return { id: course.courseId, isNew: false };
  }
  const key = course.markSent();
  const result = await addCourseAction(course.values, key).catch((): SaveResult => LOST);
  if (result.kind === 'saved') {
    course.markMade(result.id);
    return { id: result.id, isNew: true };
  }
  if (result.kind === 'gone') {
    // Deleted since an earlier try: the next one starts anew.
    course.markMade(null);
  } else if (isRefusal(result)) {
    course.markRefused();
  }
  return result;
}

/** The name and the description may have changed since the course was made. */
async function saveDetails(id: string, course: CourseToSave): Promise<CourseEnd | null> {
  const met = course.met.current;
  const input = met
    ? { ...changeOfMet(course.values, met), rules: RULES }
    : { values: withPhoto(course.values, course.values.title), rules: RULES };
  const result = await changeCourseAction(id, input).catch((): SaveResult => LOST);
  if (result.kind === 'saved') {
    if (met) {
      const { updatedAt = met.course.updatedAt } = result;
      const seen = { ...met.course, updatedAt };
      course.met.current = { ...met, course: seen, initial: course.values };
    }
    return null;
  }
  if (result.kind === 'changed_meanwhile' && result.now) {
    return meet(course, result.now);
  }
  if (result.kind === 'invalid') {
    return result;
  }
  const isGone = result.kind === 'gone';
  if (isGone) {
    course.met.current = null;
    course.markMade(null);
    course.markEdit(asNew(course.edit));
  }
  return { kind: 'refused', failure: result, made: !isGone };
}

async function saveContent(id: string, course: CourseToSave): Promise<CourseEnd> {
  const end = await saveEdit({
    courseId: id,
    edit: course.edit,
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
  const result = await sendPictureAction(end.id, course.picture).catch((): SaveResult => LOST);
  if (result.kind === 'saved') {
    return end;
  }
  if (end.modules) {
    course.markEdit(editOf(end.modules));
  }
  const failure = result.kind === 'no_picture' ? result : ({ kind: 'no_picture' } as const);
  return { kind: 'refused', failure, made: true };
}

/**
 * Makes the course, then puts its modules in. After a failure it goes on where it stopped, with
 * the same course: trying again never makes a second one.
 */
export async function saveCourse(course: CourseToSave, hasContent: boolean): Promise<CourseEnd> {
  const made = await makeCourse(course);
  if (!('id' in made)) {
    if (made.kind === 'changed_meanwhile' && made.now) {
      return meet(course, made.now);
    }
    return made.kind === 'invalid' ? made : { kind: 'refused', failure: made, made: false };
  }
  const refused = made.isNew ? null : await saveDetails(made.id, course);
  if (refused) {
    return refused;
  }
  const end: CourseEnd =
    hasContent && !isStored(course.edit)
      ? await saveContent(made.id, course)
      : { kind: 'saved', id: made.id, modules: null };
  return end.kind === 'saved' ? savePicture(end, course) : end;
}
