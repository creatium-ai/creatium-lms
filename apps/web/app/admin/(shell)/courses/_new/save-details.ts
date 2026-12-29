import { changeCourseAction } from '../_actions/actions';
import type { SaveResult } from '../_actions/change';
import { withPhoto } from '../_cover/picture';
import { changeOfMet } from '../_form/course-met';
import type { SeenForm } from '../_form/seen-form';
import { keyedTry } from './kept-course';
import type { CourseToSave } from './save-course';

/** The course has its name and description here. What it opens is in its modules. */
const RULES = { contentOptional: true, contentFixed: true } as const;

/** What the page now takes as shown of a met course: what it has just saved. */
function keepSeen(course: CourseToSave, met: SeenForm, updatedAt = met.course.updatedAt): void {
  const chosePhoto = course.values.coverPhoto !== met.initial.coverPhoto && !course.picturePending;
  const coverVersion = chosePhoto && course.values.coverPhoto ? null : met.course.coverVersion;
  const seen = { ...met.course, updatedAt, coverVersion };
  course.met.current = { ...met, course: seen, initial: course.values };
}

function detailsOf({ values, picturePending }: CourseToSave, met: SeenForm | null) {
  const keepsCover = picturePending || values.coverPhoto === met?.initial.coverPhoto;
  const typed = keepsCover ? { ...values, coverPhoto: '' } : values;
  return met
    ? { ...changeOfMet(typed, met), rules: RULES }
    : { values: picturePending ? typed : withPhoto(typed, typed.title), rules: RULES };
}

/** Updates an existing draft using only what the author has had a chance to review. */
export async function sendDetails(id: string, course: CourseToSave): Promise<SaveResult> {
  const met = course.met.current;
  if (keyedTry(course.sent)) {
    course.markSent(course.values);
  }
  const input = detailsOf(course, met);
  const result = await changeCourseAction(id, { ...input, wasPublished: course.isLive }).catch(
    (): SaveResult => ({ kind: 'unreachable' }),
  );
  if (result.kind === 'saved' && met) {
    keepSeen(course, met, result.updatedAt);
  } else if (result.kind === 'category_moved' && met) {
    course.met.current = { ...met, initial: { ...met.initial, category: result.category } };
  }
  return result;
}
