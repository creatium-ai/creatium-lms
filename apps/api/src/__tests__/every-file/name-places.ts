import { filesIn, jsonIn } from '../../course-file/__tests__/course-world.js';
import { type Files } from './company.js';
import { kept, keptInOneForm } from './names.js';
import { rowsIn, typedIn } from './spreadsheet.js';

type Says = (files: Files) => string | undefined | Promise<string | undefined>;

/** The cell of a CSV file in the first line that has this action, or else in the first line. */
const inCsv =
  (file: 'learners' | 'everyCourse' | 'logOfPerson' | 'logOfCourse', column: string, action = '') =>
  (files: Files): string | undefined => {
    const row = rowsIn(files[file]).find((one) => (one.Action ?? '').startsWith(action));
    return row && typedIn(row[column]);
  };

const inJson =
  (file: string, list: string, key: string): Says =>
  ({ data }) =>
    (JSON.parse(data[`${file}.json`]) as Record<string, Record<string, string>[]>)[list][0][key];

const SIGNS: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" };
const read = (html: string): string =>
  html.replaceAll(/&(amp|lt|gt|quot|#39);/g, (_, sign: string) => SIGNS[sign]);

/** The page in the data of a person: a column of the first row under a heading. */
const onThePage =
  (heading: string, column: string): Says =>
  ({ data }) => {
    const [, table] = data['index.html'].split(`<h2>${heading}</h2>`);
    const [head, row] = [...table.matchAll(/<tr>(.*)<\/tr>/g)].map(([, cells]) =>
      [...cells.matchAll(/>([^<]*)<\/t[hd]>/g)].map(([, text]) => read(text)),
    );
    return row[head.indexOf(column)];
  };

interface Place {
  says: Says;
  /** How the LMS keeps what was typed. */
  kept: (typed: string) => string;
}
const at = (says: Says, as = kept): Place => ({ says, kept: as });

/** Every place in a file that has the name of a person, a team, a group, a course or a path. */
export const NAME_PLACES: Record<string, Place> = {
  'the person in the file of a course': at(inCsv('learners', 'Name')),
  'the team in the file of a course': at(inCsv('learners', 'Team'), keptInOneForm),
  'the person in the file of every course': at(inCsv('everyCourse', 'Name')),
  'the team in the file of every course': at(inCsv('everyCourse', 'Team'), keptInOneForm),
  'the course in the file of every course': at(inCsv('everyCourse', 'Course')),
  'the person in the audit log': at(inCsv('logOfPerson', 'What')),
  'the group in the audit log': at(
    inCsv('logOfPerson', 'Course or group', 'group.person_added'),
    keptInOneForm,
  ),
  'the course of a person in the audit log': at(
    inCsv('logOfPerson', 'Course or group', 'enrolment.added'),
  ),
  'the course in the audit log': at(inCsv('logOfCourse', 'What')),
  'the person on the page of their data': at(onThePage('Details', 'Name')),
  'the team on the page of their data': at(onThePage('Teams', 'Team'), keptInOneForm),
  'the group on the page of their data': at(onThePage('Groups', 'Group'), keptInOneForm),
  'the course on the page of their data': at(onThePage('Enrollments', 'Course')),
  'the path on the page of their data': at(onThePage('Learning paths', 'Learning path')),
  'the person in the JSON of their data': at(inJson('person', 'details', 'display_name')),
  'the team in the JSON of their data': at(inJson('person', 'teams', 'team'), keptInOneForm),
  'the group in the JSON of their data': at(inJson('person', 'groups', 'group'), keptInOneForm),
  'the course in the JSON of their data': at(inJson('learning', 'enrollments', 'course')),
  'the path in the JSON of their data': at(inJson('learning', 'learning_paths', 'path')),
  'the course as a file': at(async ({ courseFile }) => jsonIn(await filesIn(courseFile)).title),
};
