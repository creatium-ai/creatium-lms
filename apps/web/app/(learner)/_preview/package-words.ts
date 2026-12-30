import { MAYBE_LOST } from '../_course/midway';
import {
  CLOSE_QUESTION,
  COME_BACK,
  COMES_WITH_YOU,
  COVER_NOTE,
  HOW_IT_COUNTS,
  STAGE_NOTE,
  START_LABEL,
} from '../_course/package-copy';

const NOTHING_KEPT = 'This is a preview. Nothing you do in the course is saved here.';
const NO_NETWORK = 'The connection is not working right now. Go on once it works again.';
const OVER = 'This preview is over. Open the course again.';

/** What a package's player says to learners speaks of saved progress. Here is what it says instead. */
export const PACKAGE_WORDS: ReadonlyMap<string, string> = new Map([
  // It starts new each time.
  [START_LABEL.in_progress, START_LABEL.not_started],
  [
    HOW_IT_COUNTS,
    'Learners are done when the course says so. In this preview it is done once you close it.',
  ],
  [COVER_NOTE.closed.text, 'The course is closed. This is a preview, so nothing was saved here.'],
  [COVER_NOTE.expired.text, OVER],
  [COVER_NOTE.ended.text, OVER],
  [
    COVER_NOTE.refused.text,
    'The course was closed because this LMS could not take what it sent. Learners would lose their latest work in it.',
  ],
  [COME_BACK, 'This is a preview, so nothing is saved here.'],
  [
    COMES_WITH_YOU,
    'Learners are done when the course says so. In this preview it is done once you opened it.',
  ],
  [MAYBE_LOST, ''],
  [CLOSE_QUESTION.waiting, NOTHING_KEPT],
  [CLOSE_QUESTION.too_large, NOTHING_KEPT],
  [STAGE_NOTE.offline, NO_NETWORK],
  [STAGE_NOTE.offline_untold, NO_NETWORK],
  [
    STAGE_NOTE.too_large,
    'The course holds more than this LMS can save. Learners would lose their latest work in it.',
  ],
  [
    STAGE_NOTE.finished,
    'You have finished in the course. This is a preview, so nothing is saved here. You can close it now.',
  ],
]);
