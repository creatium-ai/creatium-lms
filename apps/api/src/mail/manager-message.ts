import { type FinishedLetter, type ManagerLetter } from '@open-lms/db';
import { learnerWords } from './course-message.js';
import { oneLine } from './escape.js';
import { button, DETAIL_TYPE, layout, type MailLinks, type MailWords } from './invite-html.js';
import { inviteColours } from './invite-message.js';
import { type MailMessage } from './mailer.js';
import { plainName, withPlainTitles } from './names.js';
import { sentenceText } from './sentence.js';
import { teamPeopleTable, type TeamPerson } from './team-people-html.js';

export interface ManagerLinks extends MailLinks {
  primaryColor?: string;
}

const OPEN = 'Open Analytics';

/** A directory can put an address in the display name too. */
function learnerName(value: string | null): string {
  const name = plainName(value ?? '');
  return name && !name.normalize('NFKC').includes('@') ? name : 'Learner';
}

const howLate = (days: number): string =>
  days === 0 ? 'Less than 1 day' : `${days} ${days === 1 ? 'day' : 'days'}`;

const andMore = (count: number, one: string, many: string): string[] =>
  count > 0 ? [`And ${count} more ${count === 1 ? one : many}`] : [];

type Letter = ManagerLetter | FinishedLetter;
interface Listed<Course> {
  name: string | null;
  courses: Course[];
  moreCourses: number;
}

/** The reader has already picked the people, and the first courses of each. */
const peopleOf = <Course extends { title: string }>(
  people: readonly Listed<Course>[],
  valueOf: (course: Course) => string,
): TeamPerson[] =>
  people.map((person) => ({
    name: learnerName(person.name),
    courses: [
      ...withPlainTitles(person.courses).map((course) => ({
        title: course.title,
        value: valueOf(course),
      })),
      ...andMore(person.moreCourses, 'course', 'courses').map((title) => ({ title })),
    ],
  }));

/** The room above the button. Outlook ignores the margin of a table, and would join the two. */
const SPACE =
  '<div aria-hidden="true" style="height:24px;font-size:1px;line-height:24px">&nbsp;</div>';

/** What one of the two emails says about its people. */
interface Told {
  subject: string;
  preheader: (company: string) => string;
  message: Pick<MailWords['message'], 'before' | 'after'>;
  people: TeamPerson[];
  /** The heading of the last column. */
  last: string;
  /** The last column in words, where there is no heading above it. */
  inText: (value: string) => string;
}

function listOf({ total }: Letter, { people, last, inText }: Told) {
  const rest = andMore(total - people.length, 'person', 'people');
  const below = rest.map(
    (line) => `<p class="ink" style="${DETAIL_TYPE}margin:12px 0 24px">${line}</p>`,
  );
  const lineOf = ({ title, value }: TeamPerson['courses'][number]) =>
    value ? `${title} · ${inText(value)}` : title;
  return {
    text: [
      ...people.map(({ name, courses }) => [name, ...courses.map(lineOf)].join('\n')),
      ...rest,
    ],
    html: [teamPeopleTable(people, last), ...(below.length ? below : [SPACE])],
  };
}

/** One email for all the teams this manager can see. */
function teamMessage(letter: Letter, links: ManagerLinks, told: Told): MailMessage {
  const frame = learnerWords(letter);
  const words: MailWords = {
    ...frame,
    preheader: told.preheader(frame.title),
    message: { ...told.message, strong: frame.title },
    details: [],
  };
  const listed = listOf(letter, told);
  const colours = inviteColours(links.primaryColor);
  const actions = [...listed.html, button(OPEN, colours, links.url)];
  return {
    to: oneLine(letter.to),
    subject: told.subject,
    html: layout(words, colours, actions, links.logo),
    text: [
      words.greeting,
      sentenceText(words.message),
      ...listed.text,
      `${OPEN}:\n${links.url}`,
      words.footer.join(' '),
    ].join('\n\n'),
  };
}

const onYourTeams = (total: number): string =>
  total === 1 ? '1 person on your teams' : `${total} people on your teams`;

/** Who is late with a course. */
export function managerMessage(letter: ManagerLetter, links: ManagerLinks): MailMessage {
  const { total } = letter;
  const subject = `${onYourTeams(total)} ${total === 1 ? 'is' : 'are'} late`;
  return teamMessage(letter, links, {
    subject,
    preheader: (company) => `Late courses at ${company}.`,
    message: { before: `${subject} with courses at `, after: '.' },
    people: peopleOf(letter.people, ({ daysLate }) => howLate(daysLate)),
    last: 'Late',
    inText: (value) => `${value} late`,
  });
}

const DAY = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const WEEK = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' });

/** Who finished a course last week, and when. */
export function finishedMessage(letter: FinishedLetter, links: ManagerLinks): MailMessage {
  const [{ courses, moreCourses, weekOf }] = letter.people;
  const isOne = letter.total === 1 && courses.length + moreCourses === 1;
  const subject = `${onYourTeams(letter.total)} finished ${isOne ? 'a course' : 'courses'}`;
  const week = `the week of ${WEEK.format(new Date(weekOf))}`;
  return teamMessage(letter, links, {
    subject,
    preheader: (company) => `Finished courses at ${company} in ${week}.`,
    message: { before: `${subject} at `, after: ` in ${week}.` },
    people: peopleOf(letter.people, ({ day }) => DAY.format(new Date(day))),
    last: 'Finished',
    inText: (value) => `finished ${value}`,
  });
}
