import {
  SPREADSHEET_COLUMNS,
  SPREADSHEET_LIMITS,
  type SpreadsheetFault,
} from '@open-lms/contracts';
import { groupLines, type GroupedCourse } from './group.js';
import { judgeCourse, type JudgedCourse } from './judge.js';
import { readLines, type LessonFile } from './lines.js';

export interface CourseFile extends Omit<LessonFile, 'lines'> {
  courses: Omit<JudgedCourse, 'faults'>[];
  /** In the order of the file. */
  faults: SpreadsheetFault[];
}

function tooManyCourses(courses: readonly GroupedCourse[]): SpreadsheetFault[] {
  const past = courses.at(SPREADSHEET_LIMITS.courses);
  return past ? [{ line: past.title.line, column: 'course', reason: 'too_many_courses' }] : [];
}

const placeIn = ({ line, column }: SpreadsheetFault): number =>
  line * (SPREADSHEET_COLUMNS.length + 1) + (column ? SPREADSHEET_COLUMNS.indexOf(column) + 1 : 0);

/** The courses of the file and all that is wrong with them. The company is not looked at. */
export function readCourses(bytes: Buffer): CourseFile {
  const { lines, ...file } = readLines(bytes);
  const grouped = groupLines(lines);
  const judged = grouped.courses.map(judgeCourse);
  const faults = [
    ...grouped.faults,
    ...tooManyCourses(grouped.courses),
    ...judged.flatMap((course) => course.faults),
  ];
  return {
    ...file,
    courses: judged.map(({ faults: _faults, ...course }) => course),
    faults: faults.sort((a, b) => placeIn(a) - placeIn(b)),
  };
}
