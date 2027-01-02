import { type DueLetter, type DueLetterCourse } from '@open-lms/db';
import { courseListHtml, type ListedCourse } from './course-list-html.js';
import { day, learnerWords, LISTED, type CourseMailLinks } from './course-message.js';
import { oneLine } from './escape.js';
import { type MailWords } from './invite-html.js';
import { inviteColours } from './invite-message.js';
import { type MailMessage } from './mailer.js';
import { withPlainTitles } from './names.js';
import { sentenceText } from './sentence.js';

/** How far the due date is from today, for a day ahead or behind. */
function dueWords({ inDays, overdue }: DueLetterCourse): string {
  if (inDays === 0 && overdue) {
    return 'Was due earlier today';
  }
  if (inDays < -1) {
    return `${-inDays} days late`;
  }
  const near = ['Was due yesterday', 'Due today', 'Due tomorrow'];
  return near[inDays + 1] ?? `Due in ${inDays} days`;
}

function subjectOf(courses: readonly DueLetterCourse[]): string {
  if (courses.length === 1) {
    const [course] = courses;
    return `${dueWords(course)}: ${oneLine(course.title)}`;
  }
  const late = courses.filter((course) => course.overdue).length;
  if (late === courses.length) {
    return `You have ${late} late courses`;
  }
  return `You have ${courses.length} courses due soon${late > 0 ? ' or late' : ''}`;
}

/** The first ones each with a button. A longer list ends with one that leads to all of them. */
function listOf(courses: readonly DueLetterCourse[], links: CourseMailLinks): ListedCourse[] {
  const first = [...courses]
    .sort((left, right) => left.inDays - right.inDays)
    .slice(0, LISTED)
    .map((course) => ({
      title: oneLine(course.title),
      note: `${dueWords(course)} · ${day.format(course.dueAt)}`,
      button: course.started ? 'Continue' : 'Start',
      url: links.courseUrl(course.id),
    }));
  const more = courses.length - first.length;
  const rest = {
    title: `And ${more} more`,
    note: 'Also due soon or late',
    button: 'Open my courses',
    url: links.coursesUrl,
  };
  return more > 0 ? [...first, rest] : first;
}

function wordsOf(letter: DueLetter, listed: readonly ListedCourse[]): MailWords {
  const frame = learnerWords(letter);
  const count = letter.courses.length;
  return {
    ...frame,
    preheader: listed.map(({ title, note }) => `${title}: ${note}`).join(', '),
    message: {
      before: `You have ${count === 1 ? 'a course' : `${count} courses`} to complete at `,
      strong: frame.title,
      after: '.',
    },
    details: [],
  };
}

const textOf = (words: MailWords, listed: readonly ListedCourse[]): string =>
  [
    words.greeting,
    sentenceText(words.message),
    ...listed.map(({ title, note, button, url }) => `${title}\n${note}\n${button}:\n${url}`),
    words.footer.join(' '),
  ].join('\n\n');

/** The mail that tells somebody which courses are due soon or late. The same input, the same mail. */
export function reminderMessage(letter: DueLetter, links: CourseMailLinks): MailMessage {
  const courses = withPlainTitles(letter.courses);
  const listed = listOf(courses, links);
  const words = wordsOf(letter, listed);
  return {
    to: oneLine(letter.to),
    subject: subjectOf(courses),
    html: courseListHtml(words, inviteColours(links.primaryColor), listed, links.logo),
    text: textOf(words, listed),
  };
}
