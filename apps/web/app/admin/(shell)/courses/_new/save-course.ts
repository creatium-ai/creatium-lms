import type { PictureBody } from '@open-lms/contracts';
import type { CourseModules } from '../../../../_api/course-shape';
import {
  addCourseAction,
  findUnansweredAction,
  readModulesAction,
  saveModulesAction,
  sendPictureAction,
} from '../_actions/actions';
import type { SaveResult } from '../_actions/change';
import type { FoundResult } from '../_actions/modules';
import type { Failure } from '../_actions/outcome';
import { withPhoto } from '../_cover/picture';
import { shownOfMet } from '../_form/course-met';
import type { FieldErrors, FormValues } from '../_form/course-form';
import type { SeenForm } from '../_form/seen-form';
import type { TheirChanges } from '../_form/their-changes';
import { asNew, editOf, isStored, type Edit } from '../_modules/edit';
import type { Clashes } from '../_modules/merge';
import { saveEdit } from '../_modules/save-edit';
import { adoptUntouched } from './draft-retry';
import { keyedTry } from './kept-course';
import { sendDetails } from './save-details';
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

export type SavePart = 'creation' | 'details' | 'lessons' | 'picture';

export type CourseEnd =
  | { kind: 'saved'; id: string; modules: CourseModules | null }
  | { kind: 'invalid'; errors: FieldErrors }
  /** Someone else changed the course in between. Nothing of this side is lost, or saved yet. */
  | { kind: 'merged'; clashes: Clashes }
  /** The course of an earlier try was changed by somebody else: it is shown, and not saved. */
  | { kind: 'met'; theirs: TheirChanges; published?: true }
  | { kind: 'refused'; failure: Failure; part: SavePart };

const LOST = { kind: 'unreachable' } as const;

const isRefusal = ({ kind }: SaveResult): boolean =>
  ['invalid', 'conflict', 'forbidden', 'signed_out'].includes(kind);

/** `isSaved`: its details are as the form says. */
type Made = { id: string; isSaved: boolean } | Exclude<SaveResult, { kind: 'saved' }>;

/** Puts what somebody else has made of the course into the wizard, to be looked over. */
function meet(course: CourseToSave, now: SeenForm): CourseEnd {
  const tries = keyedTry(course.sent)?.tries;
  const wasSaved = course.courseId !== null && tries?.length === 1;
  const before = course.met.current?.initial ?? (wasSaved ? tries?.[0] : undefined);
  const taken = adoptUntouched(course.values, now.initial, before);
  const shown = shownOfMet(taken.values, now, course.picturePending);
  const theirs = { ...shown, hasOthers: shown.hasOthers || taken.hasOthers };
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

/** The details of a course that was met, or made before there was a key, as the form says now. */
async function saveDetails(id: string, course: CourseToSave): Promise<CourseEnd | null> {
  const result = await sendDetails(id, course);
  if (result.kind === 'saved') {
    return null;
  }
  if (result.kind === 'changed_meanwhile' && result.now) {
    return meet(course, result.now);
  }
  if (result.kind === 'invalid') {
    return result;
  }
  if (result.kind === 'published_meanwhile') {
    return { kind: 'refused', failure: result, part: 'details' };
  }
  // Nothing is known of what is stored now: the next try reads it again and compares.
  course.met.current = null;
  if (result.kind === 'gone') {
    startAnew(course);
    return { kind: 'refused', failure: result, part: 'creation' };
  }
  const failure = result.kind === 'changed_meanwhile' ? LOST : result;
  return { kind: 'refused', failure, part: 'details' };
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
    : { kind: 'refused', failure: end.failure, part: 'lessons' };
}

type Saved = Extract<CourseEnd, { kind: 'saved' }>;

/** Last, so that everything else is there if only the picture is refused. */
async function savePicture(end: Saved, course: CourseToSave): Promise<CourseEnd> {
  if (course.picture === null) {
    return end;
  }
  const coverVersion = course.met.current?.course.coverVersion ?? null;
  const picture = { ...course.picture, coverVersion };
  const result = await sendPictureAction(end.id, picture, course.isLive).catch(
    (): SaveResult => LOST,
  );
  if (result.kind === 'saved') {
    return end;
  }
  if (end.modules) {
    course.markEdit(editOf(end.modules));
  }
  if (result.kind === 'changed_meanwhile' && result.now) {
    return meet(course, result.now);
  }
  const said = result.kind === 'no_picture' || result.kind === 'published_meanwhile';
  return { kind: 'refused', failure: said ? result : { kind: 'no_picture' }, part: 'picture' };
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
  return { kind: 'refused', failure: result, part: isThere ? 'details' : 'creation' };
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
