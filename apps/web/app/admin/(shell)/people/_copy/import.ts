import {
  IMPORT_LIMITS,
  OWN_VALUE_LIMITS,
  type ImportCheckResponse,
  type ImportReason,
  type ImportResponse,
  type ImportRow,
} from '@open-lms/contracts';

export const IMPORT_CSV = 'Import CSV';
export const IMPORT_TITLE = 'Import people';
export const IMPORT_LEAD =
  'Add many people at once from a spreadsheet. You see what will happen before anything is saved.';

export const number = (value: number): string => value.toLocaleString('en-US');
export const people = (count: number): string =>
  count === 1 ? '1 person' : `${number(count)} people`;
const lines = (count: number): string => (count === 1 ? '1 line' : `${number(count)} lines`);

export const FILE_LABEL = 'CSV file';
export const FILE_HINT = `CSV, up to 5 MB and ${number(IMPORT_LIMITS.lines)} people.`;
export const DROP_HERE = 'Drag your file here';
export const CHOOSE_FILE = 'Choose a file';
export const NOT_CSV =
  'This is not a CSV file. In Excel or Google Sheets, save or download it as CSV, then choose that.';
export const TOO_BIG = 'This file is over 5 MB. Split it into smaller files.';

export const COLUMNS_TITLE = 'What the file needs';
export const COLUMNS_ABOUT =
  'The first line names the columns, in any order. Only email has to be there. A column with the name of one of your own fields fills that field.';
export const COLUMNS: readonly { name: string; about: string }[] = [
  { name: 'email', about: 'One person on each line.' },
  { name: 'name', about: 'As it should show in the LMS.' },
  { name: 'team', about: 'The name of a team you have. New people without one are in no team.' },
  {
    name: 'role',
    about: 'Learner, Manager, Creator or Admin. New people without one are learners.',
  },
  {
    name: 'direct manager',
    about: 'The email of who they report to, here or in this file. It gives no access.',
  },
  { name: 'start date', about: 'Their first day at work, such as 2026-12-28.' },
];
export const UPDATE_LABEL = 'Also update people who are already here';
export const UPDATE_ABOUT =
  'They are found by email. Their name, team, direct manager and start date are replaced, and a role is added. An empty cell changes nothing.';
export const GET_EXAMPLE = 'Download an example file';

export const checkingFile = (file: string): string => `Checking ${file}`;
export const CHECKING_ABOUT = 'Nothing is saved yet.';

/** What an import does not do for the people it adds. */
const NEED_ACCOUNT =
  "a sign-in account, unless your organization's own sign-in already knows them.";
export const NO_INVITES_SENT = `No invites are sent. New people also need ${NEED_ACCOUNT}`;
export const inviteNext = (whom: string): string =>
  `No invites were sent. Invite ${whom} from People. They also need ${NEED_ACCOUNT}`;
export const INVITE_NEXT = inviteNext('them');
export const GUESSED_LETTERS =
  'This file is not saved as UTF-8, so check that names with accents look right. If not, save it as CSV UTF-8 and choose it again.';
export const ownColumnsCopy = (fields: readonly string[]): string =>
  fields.length === 1
    ? `This column fills one of your own fields: ${fields[0]}.`
    : `These columns fill your own fields: ${fields.join(', ')}.`;
export const ignoredCopy = (columns: readonly string[]): string =>
  columns.length === 1
    ? `This column is not used: ${columns[0]}.`
    : `These columns are not used: ${columns.join(', ')}.`;

export const COUNTS_LABEL = 'What is in the file';
export const COUNT_COPY = {
  new: 'new',
  changed: 'to change',
  existing: 'already here',
  refused: "can't be used",
} as const satisfies Record<keyof ImportCheckResponse['counts'], string>;

export const REFUSED_TITLE = "Lines that can't be used";
export const REFUSED_ABOUT = 'These are left out. Fix them in your file and import it again later.';
export const REFUSED_FOR_LIMIT =
  'For people over the limit, try those lines again when there is room. Fix any other errors in the file first.';
/** Only a file with such a cell needs this said. */
export const MARKED =
  "In the download, a ' stands before a =, +, - or @ that a spreadsheet could run as a formula. You can leave it there: it is taken off when you use the file again.";
export const NEW_TITLE = 'People to add';
export const EXISTING_TITLE = 'Already here';
export const EXISTING_ABOUT = 'Nothing about them is changed.';
export const GET_REFUSED = 'Download these lines';
export const getLeftOut = (count: number): string =>
  count === 1 ? 'Download the line left out' : `Download the ${number(count)} lines left out`;
export const lineLabel = (line: number): string => `Line ${number(line)}`;
export const showMore = (count: number): string => `Show ${number(count)} more`;
export const notShown = (count: number): string => `${number(count)} more in the file, not shown.`;
/** For a list none of whose lines came. */
export const noneShown = (count: number): string => `${lines(count)}, not shown here.`;
export const EMPTY_LINE = 'No email';

export const REASONS: Readonly<Record<ImportReason, string>> = {
  unknown_manager:
    'Nobody here or in this file has the email of the direct manager, or they are left out or deactivated.',
  own_manager: 'Nobody can be their own direct manager.',
  manager_loop:
    'This would make people report to each other in a circle. Check the direct managers.',
  people_limit: 'This person would take the organization over its people limit.',
  extra_cells: 'It has more cells than there are columns. Put quotes around a cell with a comma.',
  no_email: 'It has no email.',
  invalid_email: 'The email is not a valid address.',
  duplicate: 'The same person is on an earlier line.',
  invalid_name: 'The name is too long, or has signs that cannot be stored.',
  unknown_role: 'There is no role with this name.',
  role_not_allowed: 'You cannot give this role with a file.',
  unknown_team: 'You have no team with this name.',
  ambiguous_team:
    'Several teams have this name. Write the one above it too, as in "Sales > North".',
  deactivated: 'This person is deactivated. Reactivate them on their page first.',
  from_directory: 'A directory keeps their name or team. Change it there.',
  several_teams: 'This person is in several teams. Change that on the Teams page.',
  above_you: 'This person may do more than you, so you cannot change them.',
  admin_role: 'A file cannot make someone who is here an admin. Do that on their page.',
  own_invalid: 'This field cannot hold what the file has.',
  own_not_number: `This number cannot be used. Write it with digits and a point, such as 1234.5. It can have ${OWN_VALUE_LIMITS.digits.before} digits before the point and ${OWN_VALUE_LIMITS.digits.after} after it.`,
  own_not_day: 'This is not a day, or not one we can read. Write it as 2026-12-28.',
  own_unclear_date: 'This day can be read in two ways. Write it as 2026-12-28.',
  own_unknown_choice: 'The list has no such choice.',
  own_taken: 'Somebody else has this already, and no two people can have the same.',
  own_twice: 'Another line has the same, and no two people can have it.',
};
/** Why a line cannot be used, with the own field it is about in front. */
export const reasonText = ({ reason, reasonField }: ImportRow): string =>
  [reasonField, reason && REASONS[reason]].filter(Boolean).join(': ');

export const CHOOSE_ANOTHER = 'Choose another file';
function mainLabel({ new: added, changed }: ImportCheckResponse['counts']): string {
  if (changed === 0) {
    return `Import ${people(added)}`;
  }
  return added === 0
    ? `Change ${people(changed)}`
    : `Add ${people(added)}, change ${number(changed)}`;
}
export function importLabel(counts: ImportCheckResponse['counts']): string {
  const { refused } = counts;
  const main = mainLabel(counts);
  return refused > 0 ? `${main}, leave out ${lines(refused)}` : main;
}
export const NOBODY_NEW = 'Nobody in this file can be added.';

export const importingTitle = (count: number): string => `Importing ${people(count)}`;
const LONG = 2000;
export const importingAbout = (count: number): string =>
  `The LMS is saving them now, with their teams and roles. ${
    count < LONG ? 'This takes a few seconds.' : 'For a file this long it can take up to a minute.'
  } Keep this page open and do not start it again. The result shows here.`;

const lasted = (seconds: number): string => {
  const minutes = Math.floor(seconds / 60);
  const rest = `${seconds % 60} ${seconds % 60 === 1 ? 'second' : 'seconds'}`;
  if (minutes === 0) {
    return rest;
  }
  const whole = `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
  return seconds % 60 === 0 ? whole : `${whole} ${rest}`;
};
export const elapsedCopy = (seconds: number): string => `Working for ${lasted(seconds)}.`;
export const stillWorking = (seconds: number): string => `Still working after ${lasted(seconds)}.`;

export const FINDING_TITLE = 'Finding out what was saved';
export const FINDING_ABOUT =
  'The connection was cut, but the import may still be running. This page looks again every few seconds, for up to 3 minutes. You do not have to do anything, and nobody is added twice.';
export const HERE_ABOUT =
  'The connection was cut, so this page checked the file again. Everyone it could add is here.';
export const NOT_SAVED_TITLE = 'Nothing has been saved so far';
export const NOT_SAVED =
  'The connection was cut, and 3 minutes later this file was still not saved. Check the file again, then import it. Nobody is added twice.';
export const UNSURE_TITLE = 'We cannot tell yet what was saved';
export const DIFFERENT_ROWS =
  'The lines that can be imported have changed. Check the file again and review the results before importing.';
export const UNSURE =
  'The connection was cut, and the LMS has not answered since. Check the file again later. If it has nothing left to import, all of it was saved. Nobody is added twice.';

export const LEAVING = {
  title: 'Leave while people are being imported?',
  message: 'The import goes on without this page, but you will not see its result here.',
  confirmLabel: 'Leave',
  cancelLabel: 'Stay here',
} as const;
export const LEAVING_UNSURE = {
  ...LEAVING,
  title: 'Leave before this page knows what was saved?',
  message:
    'Leaving stops nothing that is still running, but you will not see here what was saved, or whether anyone has a step left.',
} as const;

export function restCopy({ existing, skipped }: ImportResponse, known: string): string | null {
  const parts = [
    existing > 0 ? `${people(existing)} ${existing === 1 ? 'was' : 'were'} ${known}.` : null,
    skipped > 0 ? `${lines(skipped)} ${skipped === 1 ? 'was' : 'were'} left out.` : null,
  ].filter((part) => part !== null);
  return parts.length > 0 ? parts.join(' ') : null;
}
export const CHANGED_MEANWHILE =
  'These numbers differ from the check, because something changed in between. Choose the file again to see its lines as they are now.';
export const SEE_PEOPLE = 'See people';
export const IMPORT_ANOTHER = 'Import another file';

export const refusedFile = (file: string): string => `${file} was not imported`;
export const CHECK_AGAIN = 'Check the file again';

export const LEFT_OUT_FILE = 'lines-left-out.csv';
export const EXAMPLE_FILE = 'people-example.csv';
const ANNA = 'anna.kowalski@example.com';
export const EXAMPLE_ROWS: readonly (readonly string[])[] = [
  ['name', 'email', 'team', 'role', 'direct manager', 'start date'],
  ['Priya Raman', 'priya.raman@example.com', '', 'Learner', ANNA, '2026-12-28'],
  ['Kowalski, Anna', ANNA, '', 'Manager', '', ''],
  ['Sam Okafor', 'sam.okafor@example.com', '', '', ANNA, ''],
  // As for someone who is here already: only what is filled in changes.
  ['', 'maya.lind@example.com', '', 'Creator', '', ''],
];
