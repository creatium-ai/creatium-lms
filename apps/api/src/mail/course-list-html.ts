import { escapeHtml } from './escape.js';
import {
  button,
  DETAIL_TYPE,
  HELPER_TYPE,
  layout,
  type InviteColours,
  type MailWords,
} from './invite-html.js';
import { type MailLogo } from './logo.js';

/** One course in a mail about several, with a button of its own. */
export interface ListedCourse {
  title: string;
  /** A small line under it. */
  note: string;
  button: string;
  url: string;
}

const listed = (colours: InviteColours, { title, note, ...link }: ListedCourse): string =>
  `<p class="ink" style="${DETAIL_TYPE}margin:0"><strong>${escapeHtml(title)}</strong></p>
<p class="muted" style="${HELPER_TYPE}margin:0 0 12px">${escapeHtml(note)}</p>
${button(link.button, colours, link.url)}`;

/** The layout of an invite, with a list of courses in the place of its one button. */
export const courseListHtml = (
  words: MailWords,
  colours: InviteColours,
  courses: readonly ListedCourse[],
  logo?: MailLogo,
): string =>
  layout(
    words,
    colours,
    courses.map((course) => listed(colours, course)),
    logo,
  );
