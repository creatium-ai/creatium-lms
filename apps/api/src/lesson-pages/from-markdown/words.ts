import { ContentUrl, type PageMark } from '@open-lms/contracts';
import { type Mark, turnsIn } from './marks.js';
import { SAY } from './messages.js';
import { type Found, mostOf, type Node, type Problem } from './read.js';
import { type LinkToken, type Token } from './scan.js';
import { tokensOf } from './tokens.js';

export interface Words extends Found {
  content: Node[];
}

const MAX_PARTS = mostOf({ type: 'hardBreak' });
const ORDER: Mark[] = ['bold', 'italic', 'underline'];

/** What the words from here on wear. */
interface Wear {
  marks: readonly Mark[];
  href?: string;
}

const marksOf = ({ marks, href }: Wear): PageMark[] => [
  ...ORDER.filter((name) => marks.includes(name)).map((type) => ({ type })),
  ...(href === undefined ? [] : [{ type: 'link' as const, attrs: { href } }]),
];

/** Puts the parts of a line together. Words that wear the same are one text, as the editor has it. */
class Writer implements Words {
  readonly content: Node[] = [];
  readonly notes: string[] = [];
  private worn = '';

  constructor(readonly problems: Problem[]) {}

  words(text: string, wear: Wear): void {
    if (text === '') {
      return;
    }
    const marks = marksOf(wear);
    const worn = JSON.stringify(marks);
    const last = this.content.at(-1);
    if (last?.type === 'text' && this.worn === worn) {
      last.text += text;
      return;
    }
    this.content.push({ type: 'text', text, ...(marks.length > 0 && { marks }) });
    this.worn = worn;
  }

  get isFull(): boolean {
    return this.content.length > MAX_PARTS;
  }

  note(note: string): void {
    this.content.push({ type: 'note', note });
    this.notes.push(note);
  }
}

const isVideo = ({ before, label }: LinkToken): boolean =>
  before === '@' && label.trim().toLowerCase() === 'video';
export const isMedia = (link: LinkToken): boolean => link.before === '!' || isVideo(link);

const hasWords = (tokens: readonly Token[], from: number, to: number): boolean =>
  tokens.slice(from, to).some((token) => token.kind !== 'text' || /[^ \t]/.test(token.text));

const LINK_RULES: [(link: LinkToken, tokens: readonly Token[], at: number) => boolean, string][] = [
  [isMedia, SAY.ownLine],
  [({ address }) => !ContentUrl.safeParse(address).success, SAY.link],
  [({ hasTitle }) => hasTitle, SAY.linkTitle],
  [({ end }, tokens, at) => !hasWords(tokens, at + 1, end), SAY.linkWords],
];

function writeLink(out: Writer, tokens: readonly Token[], at: number, wear: Wear): void {
  const link = tokens[at] as LinkToken;
  const broken = LINK_RULES.find(([breaks]) => breaks(link, tokens, at));
  if (broken) {
    out.problems.push({ line: link.line, message: broken[1] });
    return;
  }
  // Only a video or a picture has a sign before it. Any other is a word before a link.
  out.words(link.before, wear);
  const href = ContentUrl.parse(link.address);
  write(out, tokens, { from: at + 1, to: link.end }, { ...wear, href });
}

function write(
  out: Writer,
  tokens: readonly Token[],
  { from, to }: { from: number; to: number },
  outer: Wear,
): void {
  const turns = turnsIn(tokens, from, to);
  let wear = outer;
  // The same mark can be on twice, as in `**a __b__ c**`: it ends with the last of them.
  const on: Mark[] = [...outer.marks];
  for (let at = from; at < to && !out.isFull; at += 1) {
    const token = tokens[at];
    const turn = turns.get(at);
    if (turn) {
      turn.ends.forEach((name) => on.splice(on.lastIndexOf(name), 1));
      wear = { ...outer, marks: [...on] };
      out.words(turn.words, wear);
      on.push(...turn.starts);
      wear = { ...outer, marks: [...on] };
    } else if (token.kind === 'text') {
      out.words(token.text, wear);
    } else if (token.kind === 'break') {
      out.content.push({ type: 'hardBreak' });
    } else if (token.kind === 'note') {
      out.note(token.note);
    } else if (token.kind === 'link') {
      writeLink(out, tokens, at, wear);
      at = token.end;
    }
  }
}

/** The words of a paragraph or a heading. `source` starts at `line`, and has no spaces around it. */
export function readWords(source: string, line: number): Words {
  const { tokens, problems } = tokensOf(source, line);
  const out = new Writer(problems);
  write(out, tokens, { from: 0, to: tokens.length }, { marks: [] });
  if (out.isFull) {
    problems.push({ line, message: SAY.tooLong });
  }
  return { content: out.content, problems, notes: out.notes };
}
