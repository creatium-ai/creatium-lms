import { type CourseLetter, type LetterCourse } from '@open-lms/db';
import { oneLine, webUrl } from './escape.js';
import { buttonHtml, type ButtonWords } from './invite-html.js';
import { inviteColours } from './invite-message.js';
import { type MailMessage } from './mailer.js';
import { sentenceText, type Sentence } from './sentence.js';

export interface CourseMailLinks {
  courseUrl: (id: string) => string;
  /** The person's own courses, for a mail about several. */
  coursesUrl: string;
  logoUrl?: string;
  primaryColor?: string;
}

/** A longer list is cut: the button has all of them. */
const LISTED = 10;

// A due date ends in UTC, and is the same day for everyone.
const day = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' });

const lineOf = ({ title, dueAt }: LetterCourse): Sentence => ({
  before: '',
  strong: oneLine(title),
  after: dueAt ? ` · Due ${day.format(dueAt)}` : '',
});

function subjectOf(courses: readonly LetterCourse[]): string {
  const [{ title }] = courses;
  return courses.length === 1
    ? `You have a new course: ${oneLine(title)}`
    : `You have ${courses.length} new courses`;
}

function wordsOf({ name, company, courses }: CourseLetter): ButtonWords {
  const listed = courses.slice(0, LISTED);
  const more = courses.length - listed.length;
  const titles = listed.map(({ title }) => oneLine(title)).join(', ');
  const called = oneLine(name ?? '');
  const companyName = oneLine(company.name);
  const isOne = courses.length === 1;
  return {
    title: companyName,
    preheader: isOne ? `From ${companyName}.` : titles,
    greeting: called ? `Hi ${called},` : 'Hi there,',
    message: {
      before: `You have ${isOne ? 'a new course' : `${courses.length} new courses`} at `,
      strong: companyName,
      after: '.',
    },
    details: [...listed.map(lineOf), ...(more > 0 ? [{ before: `And ${more} more.` }] : [])],
    button: isOne ? 'Open the course' : 'Open my courses',
    fallback: { question: 'Button not working?', link: 'Open this link' },
    footer: [
      'This is an automated message. Please do not reply.',
      `You're receiving this because you have an account at ${companyName}.`,
    ],
  };
}

function textOf(words: ButtonWords, url: string): string {
  return [
    words.greeting,
    sentenceText(words.message),
    ...words.details.map(sentenceText),
    `${words.button}:\n${url}`,
    words.footer.join(' '),
  ].join('\n\n');
}

/** The mail that tells somebody of their new courses. Pure: the same input, the same mail. */
export function newCoursesMessage(letter: CourseLetter, links: CourseMailLinks): MailMessage {
  const words = wordsOf(letter);
  const { courses } = letter;
  const url = courses.length === 1 ? links.courseUrl(courses[0].id) : links.coursesUrl;
  return {
    to: oneLine(letter.to),
    subject: subjectOf(courses),
    html: buttonHtml(words, inviteColours(links.primaryColor), {
      url,
      logoUrl: webUrl(links.logoUrl),
    }),
    text: textOf(words, url),
  };
}
