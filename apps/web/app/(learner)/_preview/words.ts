import type { MyItem } from '../../_api/my-outline';
import type { MyCourseKind } from '../../_api/my-course';
import type { MessageKind } from '../_ui/state-copy';

export const NOTHING_SAVED = 'Preview. Nothing is saved.';
export const OTHER_SITE = `${NOTHING_SAVED} The other site may still count your visit.`;
/** Of a lesson that Creatium made: its package opens the lesson on Creatium's site. */
export const AT_CREATIUM =
  'Preview. Nothing is saved here. This lesson plays from Creatium, which may keep a record.';
export const TO_THE_COURSE = 'Back to the course';

/** Why a lesson of this kind does not open in the preview. Null: it does. */
const NOT_HERE: Readonly<Record<MyCourseKind, string | null>> = {
  link: null,
  page: null,
  video: null,
  scorm: null,
  cmi5: null,
  session: 'Learners sign up for a date here. The preview doesn’t take any sign-ups.',
  questions: 'Learners answer questions here. The preview doesn’t ask them.',
  collection: 'Learners add entries here. The preview doesn’t take any.',
  poll: null,
  assignment: 'Learners hand in their work here. The preview doesn’t take any.',
  file: 'Uploaded files can’t be opened in the preview yet.',
  lti: 'This lesson opens in another tool, which keeps its own records. The preview doesn’t open it.',
  coach: 'Learners talk to a coach here. The preview doesn’t start a session.',
  roleplay: 'Learners practice in a roleplay here. The preview doesn’t start a session.',
  other: 'This lesson can’t be opened in the preview yet.',
};

export const whyNotHere = ({ kind }: MyItem): string | null => NOT_HERE[kind];

/** The usual words speak of progress that is saved. */
export const PREVIEW_WORDS: Partial<Record<MessageKind, string>> = {
  course_not_found: 'It may have been deleted, or the link may be old.',
  item_not_found: 'It may have been taken out, or the link may be old.',
  signed_out_midway: 'Your sign-in ended while you were here. Sign in again to carry on.',
  error_midway: 'The course may have changed since you opened it. Try again.',
};
