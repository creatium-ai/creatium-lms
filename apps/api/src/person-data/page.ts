import { type KeptBack, type PersonRow } from '@open-lms/db';
import { type Section } from './section.js';

const ESCAPED: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
const escaped = (text: string): string => text.replace(/[&<>"']/g, (one) => ESCAPED[one]);

const TIME = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})[\d:.]*(?:Z|\+00:00)$/;
/** Values that are codes, not words somebody typed. */
const CODES = new Set(['action', 'kind', 'state', 'provider', 'role', 'source', 'status']);

function asCode(code: string): string {
  if (code === 'connector.own_connected') {
    return 'Connected a personal account';
  }
  if (code === 'connector.own_disconnected') {
    return 'Disconnected a personal account';
  }
  // The rest of the product writes it with two l's.
  const words = code.replaceAll(/[._-]+/g, ' ').replace(/^enrolment\b/, 'enrollment');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function shown(name: string, value: unknown): string {
  if (value === null || value === undefined) {
    return '–';
  }
  if (typeof value === 'boolean') {
    return value ? 'Yes' : 'No';
  }
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  if (CODES.has(name)) {
    return asCode(text);
  }
  // Only columns of times: a course can have a title that looks like one.
  return /_at$|^since$/.test(name) ? text.replace(TIME, '$1 $2 UTC') : text;
}

const STYLE = `body{font:16px/1.5 system-ui,sans-serif;color:#1d1d1f;max-width:70rem;margin:0 auto;padding:1.5rem}
h1{font-size:1.75rem}h2{font-size:1.15rem;margin:2rem 0 .5rem}
.wide{overflow-x:auto}table{border-collapse:collapse;width:100%}
th,td{text-align:left;vertical-align:top;padding:.4rem .75rem .4rem 0;border-bottom:1px solid #ddd;overflow-wrap:anywhere;min-width:6rem}
th{font-weight:600;overflow-wrap:normal}p,li{max-width:42rem}`;

/** The start of the page. It loads nothing and runs nothing, also when a title holds a script. */
export const pageStart = (at: Date): string => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Personal data</title>
<style>${STYLE}</style>
</head>
<body>
<h1>Personal data</h1>
<p>This is what the learning system keeps about one person, as of ${shown('made_at', at.toISOString())}. The JSON files beside this page hold the same in full, for use in other programs.</p>
`;

export const sectionStart = ({ title, columns }: Section): string =>
  columns.length === 0
    ? `<h2>${escaped(title)}</h2>\n`
    : `<h2>${escaped(title)}</h2>\n<div class="wide"><table>\n<tr>${columns
        .map(([, words]) => `<th scope="col">${escaped(words)}</th>`)
        .join('')}</tr>\n`;

export const sectionRow = ({ columns }: Section, row: PersonRow): string =>
  columns.length === 0
    ? ''
    : `<tr>${columns
        .map(([name]) => `<td>${escaped(shown(name, row[name]))}</td>`)
        .join('')}</tr>\n`;

/** `file` is where the rows are in full. */
export function sectionEnd({ columns }: Section, rows: number, file: string): string {
  if (columns.length === 0) {
    return `<p>${rows === 0 ? 'None.' : `${String(rows)}, in ${escaped(file)}.`}</p>\n`;
  }
  return `</table></div>\n${rows === 0 ? '<p>None.</p>\n' : ''}`;
}

/** One line for each reason the list has for keeping a table back, so none can be forgotten. */
const NOT_GIVEN: Readonly<Record<KeptBack, string>> = {
  sign_in:
    'How the person signs in: passwords, codes, invitations and linked sign-in accounts. Also the link of their calendar app.',
  short_lived: 'Passes that open a lesson for a short time.',
  services: 'The keys of connected services, and what was read from those services.',
  company:
    "The organization's own settings, videos and course files, also those this person added.",
};
const ALSO_NOT_GIVEN = [
  'Names and email addresses of other people. Where somebody else did something, it says "an admin".',
  'What this person changed on courses, settings and other people.',
  'Comments that outside tools sent with a score, because they can name others.',
  'The reason somebody gave when they marked a course or a lesson as completed, or corrected a score, for this person.',
  'Files a lesson saved that may name other people and cannot be read as text.',
  'The content of the courses.',
  'Messages other people sent to this person. What this person wrote is only in a file they download themselves.',
  "An AI coach's notes about the person.",
];

/** For an admin's file. Who wrote them gets them in their own. */
const NO_NOTES =
  'The private notes this person wrote for themselves in lessons. Only they can download those.';

export const pageEnd = (hasOwnWords: boolean): string => `<h2>What is not in this file</h2>
<ul>
${[...Object.values(NOT_GIVEN), ...ALSO_NOT_GIVEN, ...(hasOwnWords ? [] : [NO_NOTES])].map((one) => `<li>${escaped(one)}</li>`).join('\n')}
</ul>
<p>Text that this person typed in a lesson is given as it was saved, but without the email addresses of others. Files that they handed in for an assignment are given as they sent them.</p>
</body>
</html>
`;
