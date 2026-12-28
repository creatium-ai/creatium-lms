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

/** One course in a mail about several, with a link of its own. */
export interface ListedCourse {
  title: string;
  /** A small line under it. */
  note: string;
  button: string;
  url: string;
}

function action(course: ListedCourse, colours: InviteColours, first: boolean): string {
  if (first) {
    return button(course.button, colours, course.url);
  }
  const style = `${DETAIL_TYPE}color:${colours.accent};font-weight:600;text-decoration:underline`;
  const label = escapeHtml(course.button);
  return `<p style="margin:0 0 24px"><a href="${escapeHtml(course.url)}" class="accent" style="${style}">${label}</a></p>`;
}

const listed = (colours: InviteColours, course: ListedCourse, first: boolean): string =>
  `<p class="ink" style="${DETAIL_TYPE}margin:0"><strong>${escapeHtml(course.title)}</strong></p>
<p class="muted" style="${HELPER_TYPE}margin:0 0 12px">${escapeHtml(course.note)}</p>
${action(course, colours, first)}`;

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
    courses.map((course, index) => listed(colours, course, index === 0)),
    logo,
  );
