import { escapeHtml } from './escape.js';
import {
  button,
  DETAIL_TYPE,
  HELPER_TYPE,
  layout,
  type InviteColours,
  type MailWords,
} from './invite-html.js';

/** One course in a mail about several, with a button of its own. */
export interface ListedCourse {
  title: string;
  /** A small line under it. */
  note: string;
  button: string;
  url: string;
}

/** A course with its due date, or a person with a line for each late course. */
export const headingWithNotes = (title: string, notes: readonly string[]): string =>
  `<p class="ink" style="${DETAIL_TYPE}margin:0"><strong>${escapeHtml(title)}</strong></p>
<p class="muted" style="${HELPER_TYPE}margin:0 0 12px">${notes.map(escapeHtml).join('<br>')}</p>`;

const listed = (colours: InviteColours, { title, note, ...link }: ListedCourse): string =>
  `${headingWithNotes(title, [note])}
${button(link.button, colours, link.url)}`;

/** The layout of an invite, with a list of courses in the place of its one button. */
export const courseListHtml = (
  words: MailWords,
  colours: InviteColours,
  courses: readonly ListedCourse[],
  logoUrl?: string,
): string =>
  layout(
    words,
    colours,
    courses.map((course) => listed(colours, course)),
    logoUrl,
  );
