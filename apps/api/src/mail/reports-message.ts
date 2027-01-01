import { REPORT_FIELD_LABELS, withoutTurnedText, type ReportField } from '@open-lms/contracts';
import { type ReportLetter } from '@open-lms/db';
import { type ToldReport } from '../saved-reports/rows.js';
import { learnerWords } from './course-message.js';
import { escapeHtml, oneLine } from './escape.js';
import {
  button,
  DETAIL_TYPE,
  HELPER_TYPE,
  layout,
  type MailLinks,
  type MailWords,
} from './invite-html.js';
import { inviteColours } from './invite-message.js';
import { type MailMessage } from './mailer.js';
import { andMore, SPACE } from './manager-message.js';
import { learnerName, plainName } from './names.js';
import { sentenceText } from './sentence.js';

interface ReportLinks extends MailLinks {
  primaryColor?: string;
  reportUrl: (id: string) => string;
}

/** A line of a report: whom it is about, when the report says so, and the rest in one line. */
interface Line {
  name: string | null;
  rest: string;
}

interface Part {
  name: string;
  url: string;
  count: string;
  lines: Line[];
  more: string[];
}

const OPEN = 'Open Analytics';
const OPEN_ONE = 'Open the report';
const WHERE = 'The page of a report has the full list. You can stop these emails there.';
const GONE = 'The team, group or course of this report is gone, or you cannot see it any more.';
const NOBODY = 'Nobody is in this report now.';
const A_REPORT = 'Your report';

const NAME: ReportField = 'name';
/** Names that somebody typed. In the others a dot or a colon belongs to a number or a time. */
const TYPED: ReadonlySet<ReportField> = new Set(['team', 'course']);

const wordsOf = (field: ReportField, said: string): string =>
  TYPED.has(field) ? plainName(said) : oneLine(withoutTurnedText(said));

/** "Team: Sales · Course: Fire safety · Late: Yes". What is empty is left out. */
function lineOf(fields: readonly ReportField[], cells: readonly (string | null)[]): Line {
  const at = fields.indexOf(NAME);
  const said = fields.flatMap((field, index) => {
    const words = field === NAME ? '' : wordsOf(field, cells[index] ?? '');
    return words === '' ? [] : [`${REPORT_FIELD_LABELS[field]}: ${words}`];
  });
  return { name: at === -1 ? null : learnerName(cells[at]), rest: said.join(' · ') };
}

function countOf({ total, gone }: ToldReport): string {
  if (gone) {
    return GONE;
  }
  return total === 0 ? NOBODY : `${total} ${total === 1 ? 'line' : 'lines'}`;
}

const partOf = (
  { id, name, told }: ReportLetter<ToldReport>['reports'][number],
  { reportUrl }: ReportLinks,
): Part => ({
  url: reportUrl(id),
  name: plainName(name) || A_REPORT,
  count: countOf(told),
  lines: told.lines.map((cells) => lineOf(told.fields, cells)),
  more: andMore(told.total - told.lines.length, 'line', 'lines'),
});

const paragraph = (css: string, html: string, look = 'ink'): string =>
  `<p class="${look}" style="${css}">${html}</p>`;

const lineHtml = ({ name, rest }: Line): string =>
  [
    ...(name === null ? [] : [paragraph(`${DETAIL_TYPE}margin:12px 0 0`, escapeHtml(name))]),
    ...(rest === ''
      ? []
      : [
          paragraph(
            `${HELPER_TYPE}margin:${name === null ? '12px' : '0'} 0 0`,
            escapeHtml(rest),
            'muted',
          ),
        ]),
  ].join('\n');

const nameHtml = ({ name, url }: Part): string =>
  `<a href="${escapeHtml(url)}" class="ink" style="color:inherit;text-decoration:underline"><strong>${escapeHtml(name)}</strong></a>`;

const partHtml = (part: Part): string => {
  const { count, lines, more } = part;
  return [
    paragraph(`${DETAIL_TYPE}margin:24px 0 0`, nameHtml(part)),
    paragraph(`${HELPER_TYPE}margin:0`, escapeHtml(count), 'muted'),
    ...lines.map(lineHtml),
    ...more.map((line) => paragraph(`${DETAIL_TYPE}margin:12px 0 0`, escapeHtml(line))),
  ].join('\n');
};

const partText = ({ name, url, count, lines, more }: Part): string =>
  [
    `${name}\n${url}\n${count}`,
    ...lines.map((line) => [line.name, line.rest].filter(Boolean).join('\n')),
    ...more,
  ].join('\n\n');

/** One email for all the reports that are due for this person. */
export function reportsMessage(letter: ReportLetter<ToldReport>, links: ReportLinks): MailMessage {
  const parts = letter.reports.map((report) => partOf(report, links));
  const frame = learnerWords(letter);
  const isOne = parts.length === 1;
  const words: MailWords = {
    ...frame,
    preheader: parts.map(({ name }) => name).join(', '),
    message: {
      before: isOne ? 'Here is your report from ' : 'Here are your reports from ',
      strong: frame.title,
      after: '.',
    },
    details: [],
  };
  const colours = inviteColours(links.primaryColor);
  const [open, url] = isOne ? [OPEN_ONE, parts[0].url] : [OPEN, links.url];
  const where = paragraph(`${HELPER_TYPE}margin:0 0 16px`, WHERE, 'muted');
  const actions = [...parts.map(partHtml), SPACE, where, button(open, colours, url)];
  return {
    to: oneLine(letter.to),
    subject: isOne ? `Report: ${parts[0].name}` : `Your ${parts.length} reports`,
    html: layout(words, colours, actions, links.logo),
    text: [
      words.greeting,
      sentenceText(words.message),
      ...parts.map(partText),
      WHERE,
      `${open}:\n${url}`,
      words.footer.join(' '),
    ].join('\n\n'),
  };
}
