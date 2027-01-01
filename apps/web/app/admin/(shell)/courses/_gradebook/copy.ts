import { LEARNERS_FILE_ROWS } from '@open-lms/contracts';
import type { FileProblem } from '../../../_ui/useFileExport';

export const GRADEBOOK_COPY = {
  title: 'Gradebook',
  intro: 'The latest score of each person in each lesson.',
  teams: 'The people of your teams, with their latest score in each lesson.',
  off: 'This course gives no course grade. An author can turn it on in the course details.',
  table: 'Scores by person and lesson',
  name: 'Name',
  search: 'Search people by name',
  placeholder: 'Search people',
  recovered: 'That page link no longer works, so this is the first page.',
  refused: 'That search could not be run, so everyone is shown. Use up to 100 characters.',
  noLessons: 'No scores to show',
  noLessonsBody:
    'No lesson in this course brings a score. Assignments and SCORM, cmi5 and LTI lessons can.',
  nobody: 'Nobody is enrolled yet',
  nobodyBody: 'People show here once they have the course.',
  noMatch: 'No people match that search',
  clear: 'Clear search',
  export: 'Export CSV',
  import: 'Import scores',
  busy: 'Exporting',
} as const;

export const EXPORT_PROBLEMS = {
  too_broad: `One file holds up to ${LEARNERS_FILE_ROWS.toLocaleString('en-US')} people.`,
  refused: 'You can no longer export these grades. Reload the page to see why.',
  gone: 'There is no file: this course is gone, or you cannot see it. Reload the page.',
  failed: 'The file could not be made just now. Try again.',
} as const satisfies Record<FileProblem, string>;

export const peopleText = (count: number): string => (count === 1 ? '1 person' : `${count} people`);
