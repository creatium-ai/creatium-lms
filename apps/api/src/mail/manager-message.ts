import { type ManagerLetter } from '@open-lms/db';
import { learnerWords } from './course-message.js';
import { oneLine } from './escape.js';
import { button, DETAIL_TYPE, layout, type MailLinks, type MailWords } from './invite-html.js';
import { inviteColours } from './invite-message.js';
import { latePeopleTable, type LatePerson } from './late-people-html.js';
import { type MailMessage } from './mailer.js';
import { plainName, withPlainTitles } from './names.js';
import { sentenceText } from './sentence.js';

interface ManagerLinks extends MailLinks {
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

/** The reader has already picked the people furthest behind, and the first late courses of each. */
const latePeople = ({ people }: ManagerLetter): LatePerson[] =>
  people.map((person) => ({
    name: learnerName(person.name),
    courses: [
      ...withPlainTitles(person.courses).map(({ title, daysLate }) => ({
        title,
        late: howLate(daysLate),
      })),
      ...andMore(person.moreCourses, 'course', 'courses').map((title) => ({ title })),
    ],
  }));

const personText = ({ name, courses }: LatePerson): string =>
  [name, ...courses.map(({ title, late }) => (late ? `${title} · ${late} late` : title))].join(
    '\n',
  );

/** The room above the button. Outlook ignores the margin of a table, and would join the two. */
const SPACE =
  '<div aria-hidden="true" style="height:24px;font-size:1px;line-height:24px">&nbsp;</div>';

function listOf(letter: ManagerLetter) {
  const people = latePeople(letter);
  const rest = andMore(letter.total - people.length, 'person', 'people');
  const below = rest.map(
    (line) => `<p class="ink" style="${DETAIL_TYPE}margin:12px 0 24px">${line}</p>`,
  );
  return {
    text: [...people.map(personText), ...rest],
    html: [latePeopleTable(people), ...(below.length ? below : [SPACE])],
  };
}

/** One email for all the teams this manager can see. */
export function managerMessage(letter: ManagerLetter, links: ManagerLinks): MailMessage {
  const { total } = letter;
  const subject =
    total === 1 ? '1 person on your teams is late' : `${total} people on your teams are late`;
  const frame = learnerWords(letter);
  const words: MailWords = {
    ...frame,
    preheader: `Late courses at ${frame.title}.`,
    message: { before: `${subject} with courses at `, strong: frame.title, after: '.' },
    details: [],
  };
  const listed = listOf(letter);
  const colours = inviteColours(links.primaryColor);
  const actions = [...listed.html, button(OPEN, colours, links.url)];
  return {
    to: oneLine(letter.to),
    subject,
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
