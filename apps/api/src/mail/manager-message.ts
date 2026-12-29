import { type ManagerLetter } from '@open-lms/db';
import { headingWithNotes } from './course-list-html.js';
import { learnerWords } from './course-message.js';
import { oneLine } from './escape.js';
import { button, DETAIL_TYPE, layout, type MailLinks, type MailWords } from './invite-html.js';
import { inviteColours } from './invite-message.js';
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

function lateBy(days: number): string {
  if (days === 0) {
    return 'Less than 1 day late';
  }
  return `${days} ${days === 1 ? 'day' : 'days'} late`;
}

const andMore = (count: number, one: string, many: string): string[] =>
  count > 0 ? [`And ${count} more ${count === 1 ? one : many}`] : [];

/** The reader has already picked the people furthest behind, and the first late courses of each. */
function listOf({ people, total }: ManagerLetter) {
  const text: string[] = [];
  const html: string[] = [];
  for (const person of people) {
    const name = learnerName(person.name);
    const courses = [
      ...withPlainTitles(person.courses).map(
        ({ title, daysLate }) => `${title} · ${lateBy(daysLate)}`,
      ),
      ...andMore(person.moreCourses, 'course', 'courses'),
    ];
    text.push([name, ...courses].join('\n'));
    // The button needs more room above it than the next name.
    html.push(headingWithNotes(name, courses, person === people.at(-1) ? 24 : 12));
  }
  for (const rest of andMore(total - people.length, 'person', 'people')) {
    text.push(rest);
    html.push(`<p class="ink" style="${DETAIL_TYPE}margin:0 0 24px">${rest}</p>`);
  }
  return { text, html };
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
