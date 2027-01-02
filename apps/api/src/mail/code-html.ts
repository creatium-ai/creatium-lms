import { escapeHtml } from './escape.js';
import { mailFooter, mailPage, type InviteColours, type MailHead } from './invite-html.js';
import { type Sentence } from './sentence.js';
import { MAIL_FONT, MAIL_THEME } from './theme.js';

/** A mail that is there for its code. The emailed sign-in code of Keycloak has the same look. */
export interface CodeWords extends MailHead {
  /** What the code is for. The strong words get the accent color. */
  purpose: Sentence;
  code: string;
  /** Under the code: "is your sign-up code". */
  label: string;
  /** One sentence to a line. */
  expiry: string[];
  footer: string[];
}

const TYPE = `font-family:${MAIL_FONT};font-size:18px;line-height:28px;color:${MAIL_THEME.ink};overflow-wrap:anywhere;word-break:break-word;`;
/** A long code is smaller, so that it fits on a line of a phone. */
const codeStyle = ({ length }: string): string =>
  `font-family:${MAIL_FONT};font-size:${length > 6 ? 32 : 48}px;line-height:1;letter-spacing:2px;`;

const line = (html: string, below: number): string =>
  `<p class="ink" style="${TYPE}margin:0 0 ${below}px">${html}</p>`;

export function codeHtml(words: CodeWords, colours: InviteColours): string {
  const { before, strong = '', after = '' } = words.purpose;
  const accent = `<span class="accent" style="color:${colours.accent}">${escapeHtml(strong)}</span>`;
  const column = [
    line(`${escapeHtml(before)}${accent}${escapeHtml(after)}`, 40),
    `<p class="accent" style="${codeStyle(words.code)}color:${colours.accent};margin:0 0 10px">${escapeHtml(words.code)}</p>`,
    line(escapeHtml(words.label), 50),
    line(words.expiry.map(escapeHtml).join('<br>'), 0),
    mailFooter(words.footer),
  ].join('\n');
  return mailPage(words, colours, column);
}
