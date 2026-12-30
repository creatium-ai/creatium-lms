import { type CreatiumCourseProblem } from '@open-lms/contracts';

const words = (text: string): string => text.trim().replaceAll(/\s*\n\s*/g, ' ');

export const CREATE = words(`
  Makes a complete course with Creatium: slides, narration and a video. It spends the organization's
  Creatium tokens, so first agree the title, topic, theme and number of slides with the person, tell
  them the cost from estimate_creatium_course, and get a clear yes. If the cost is not known, say so,
  and get a clear yes all the same. Creatium also publishes the lesson at a link that anyone who has
  it can open, so tell them not to include anything confidential. It takes a while: this answers at once, and the
  course then appears in the LMS under Courses as an unpublished draft. You cannot publish or assign
  it; a person checks it and does that. Use list_creatium_courses to see how it is coming along.`);
export const OPTIONS = words(`
  The themes and presenters the organization has at Creatium, with their ids. Call it before
  create_creatium_course, and let the person choose by name.`);
export const REMIX = words(`
  Makes a new course from one that Creatium made before, with the changes the person describes. The
  first course stays as it is. It works from the lesson at Creatium, so changes made to the course
  in the LMS are not in it. It can change what the slides say and show, but it cannot add a
  knowledge check or a simulation, so do not offer that. It spends Creatium tokens for new narration, a new video and new pictures,
  so agree the title and the changes first and get a clear yes. Creatium also publishes the new lesson
  at a link that anyone who has it can open, so tell them not to include anything confidential. It
  takes a while, and arrives under Courses as an unpublished draft that a person has to check and
  publish.`);
export const COST = words(`
  What a course with this many slides costs in the organization's Creatium tokens, and how many
  tokens are left. Costs nothing. Call it before create_creatium_course and tell the person.`);
export const LIST = words(`
  The courses the signed-in person asked Creatium for, newest first: whether each is being made, is
  ready as a draft in the LMS, or failed and why. With whose set to everyone: every finished course
  Creatium made for the organization, to choose one for remix_creatium_course. It
  shows only the 20 newest, so say that there may be older ones.`);

export const FAILED: Record<CreatiumCourseProblem, string> = {
  not_allowed:
    'This was stopped, because you or your assistant could no longer make courses at the time. Look for the lesson in Creatium before asking again.',
  key_missing: 'Creatium is not connected. An admin can connect it in Settings, Creatium.',
  key_refused: 'Creatium refused the saved key. An admin can replace it in Settings, Creatium.',
  no_access: 'The Creatium key may not make lessons. An admin can check it at Creatium.',
  out_of_tokens: 'The organization has too few Creatium tokens for this course.',
  not_accepted: 'Creatium did not accept the request. Check what was asked for, then ask again.',
  lesson_gone:
    'Creatium could not find the lesson to start from. It may be deleted, or belong to another Creatium account than the saved key. If neither, Creatium may not offer this yet. Start from another course, or make a new one.',
  not_made: 'Creatium could not finish this course. Look for the lesson in Creatium, or ask again.',
  remix_not_applied:
    'Creatium could not make this change, and asking for the same again will not help. An unchanged copy of the lesson is in Creatium. Describe what the slides should say instead. A knowledge check or a simulation cannot be added this way.',
  lost: 'Creatium no longer knows this course. Look for the lesson in Creatium before asking again.',
  package_refused: 'The LMS could not open the finished course. The lesson is still in Creatium.',
  no_room: 'The LMS has no storage left for this course. The lesson is still in Creatium.',
  timed_out: 'This took too long and was stopped. Look for the lesson in Creatium first.',
};
/** Creatium answered a question with a no. Trying again helps only with a limit. */
export const REFUSED = {
  key_refused: FAILED.key_refused,
  no_access: FAILED.no_access,
  limit_reached:
    'The Creatium account has reached a limit. Wait a minute. If it stays, an admin can check the account at Creatium.',
  not_accepted:
    'Creatium did not accept the question. The account may have no presenter yet. An admin can check that at Creatium.',
};
export const DELETED = 'It arrived under Courses, and the course has been deleted since.';

export const GOING = {
  making: 'Creatium is making it. It will appear under Courses as a draft.',
  ready:
    'It arrived under Courses as a draft. If nobody has published it yet, a person has to check it and do that.',
};
