import { LEARNERS_FILE_ROWS, SURVEY_GROUP } from '@open-lms/contracts';
import type { FileProblem } from '../../../_ui/useFileExport';

export const POLL_REPORT = {
  results: 'Results',
  answers: 'Who answered what',
  name: 'Name',
  answer: 'Answer',
  anonymous: `Answers are anonymous. New ones appear in groups of ${SURVEY_GROUP}, and changed ones with the next group.`,
  tooFew: 'Results show once enough people have answered.',
  everyone: 'Everyone who answered in this course.',
  noPeople: 'Nobody you can see has answered yet.',
  course: 'Course report',
} as const;

export const POLL_EXPORT: Record<FileProblem, string> = {
  too_broad: `One file holds up to ${LEARNERS_FILE_ROWS.toLocaleString('en-US')} people.`,
  refused: 'You can no longer export this. Reload the page to see why.',
  gone: 'There is no file: this poll is gone, or you cannot see it. Reload the page.',
  failed: 'The file could not be made just now. Try again.',
};

export const answeredBy = (people: number): string =>
  people === 1 ? '1 person answered' : `${people} people answered`;

export const firstOnly = (shown: number): string =>
  `The first ${shown} people. The CSV file has everyone.`;
