import { escapeHtml } from './escape.js';
import { MAIL_FONT, MAIL_THEME } from './theme.js';

/** A course, or the line that says how many more there are: that one has no `value`. */
interface TeamCourse {
  title: string;
  /** How late it is, or the day it was finished. */
  value?: string;
}

export interface TeamPerson {
  name: string;
  courses: TeamCourse[];
}

const T = MAIL_THEME;
// On every cell, because Outlook for Windows does not hand the type of a table down to its cells.
const TYPE = `font-family:${MAIL_FONT};font-size:14px;line-height:22px;`;
const MUTED = `${TYPE}color:${T.muted};`;
const HEADER = 'font-weight:600;';
// A name can be one long word. The last column goes without this, or a phone could break
// inside "34 days".
const WRAP = 'overflow-wrap:anywhere;word-break:break-word;';

const heading = (label: string, right: number, width = ''): string =>
  `<th scope="col" class="muted" align="left"${width} style="${MUTED}${HEADER}padding:0 ${right}px 8px 0">${label}</th>`;

// Set widths, or a long title would squeeze the name to a letter a line on a phone. 76px holds
// "1234 days" on one line, and "Less than 1 day" on two.
const headings = (last: string): string => `<thead><tr>
${heading('Person', 12, ' width="30%"')}
${heading('Course', 12)}
${heading(last, 0, ' width="76"')}
</tr></thead>`;

/** The number stays with its unit, also in programs that ignore `white-space`. */
const unbroken = (value: string): string => escapeHtml(value).replace(/ (?=\S+$)/, '&nbsp;');

/** Each person has one line above and a little room around it; their courses stay together. */
function edges(at: number, count: number) {
  const first = at === 0;
  const padding = (right: number) =>
    `padding:${first ? 10 : 0}px ${right}px ${at === count - 1 ? 10 : 4}px 0`;
  return {
    line: first ? ' hairline' : '',
    style: (right: number) =>
      `${first ? `border-top:1px solid ${T.hairline};` : ''}${padding(right)}`,
  };
}

function courseCells({ title, value }: TeamCourse, { line, style }: ReturnType<typeof edges>) {
  const cell = (html: string, css: string, span = '') =>
    `<td${span} class="muted${line}" align="left" valign="top" style="${MUTED}${css}">${html}</td>`;
  // Over both columns: an empty cell is read out as "blank", and Outlook can drop its line.
  return value === undefined
    ? cell(escapeHtml(title), WRAP + style(0), ' colspan="2"')
    : cell(escapeHtml(title), WRAP + style(12)) + cell(unbroken(value), style(0));
}

/** The name is the header of all rows of this person: seen once, and read out with each course. */
function personRows({ name, courses }: TeamPerson): string {
  const count = courses.length;
  const span = count > 1 ? ` rowspan="${count}"` : '';
  // It reaches from the first row to the last, so it has the edges of both.
  const { line, style } = edges(0, 1);
  const header = `<th scope="row"${span} class="ink${line}" align="left" valign="top" style="${TYPE}color:${T.ink};${HEADER}${WRAP}${style(12)}">${escapeHtml(name)}</th>`;
  return courses
    .map(
      (course, at) => `<tr>${at === 0 ? header : ''}${courseCells(course, edges(at, count))}</tr>`,
    )
    .join('\n');
}

/** Who is late with what, or who finished what. `last` is the heading of the last column. A real table with header cells, so without the role of a layout table. */
export const teamPeopleTable = (people: readonly TeamPerson[], last: string): string =>
  `<table width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;table-layout:fixed">
${headings(last)}
<tbody>
${people.map(personRows).join('\n')}
</tbody>
</table>`;
