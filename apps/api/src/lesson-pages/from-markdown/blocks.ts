import { MAX_LIST_DEPTH } from '@open-lms/contracts';
import { indentOf, isBlank, type Line, outdented, trimmed, withoutTabs } from './lines.js';
import { goesOn, listAt, readList } from './lists.js';
import { readMedia } from './media.js';
import { SAY } from './messages.js';
import { endOfHeading, endOfParagraph, readHeading, readParagraph } from './paragraphs.js';
import { foundIn, mostOf, type Read, refused } from './read.js';
import { type StartKind, startOf } from './starts.js';

/** What a block stands in. A list in a list is one deeper. */
interface Place {
  inside: 'page' | 'list' | 'quote';
  depth: number;
}

/** A block that was found: where it ends, and how to read it. */
interface Block {
  end: number;
  read: (place: Place) => Read;
}
type Find = (lines: readonly Line[], from: number) => Block;

const kind =
  (
    endOf: (lines: readonly Line[], from: number) => number,
    read: (lines: readonly Line[]) => Read,
  ): Find =>
  (lines, from) => {
    const end = endOf(lines, from);
    return { end, read: () => read(lines.slice(from, end)) };
  };

const oneLine = (_: readonly Line[], from: number): number => from + 1;

function endOfQuote(lines: readonly Line[], from: number): number {
  let at = from + 1;
  while (at < lines.length && !isBlank(lines[at].text)) {
    if (startOf(lines[at].text) !== 'quote' && !goesOn(lines[at].text)) {
      break;
    }
    at += 1;
  }
  return at;
}

/** Without the sign and the one space after it. */
const quoted = ({ text, at }: Line): Line => {
  const line = text.slice(indentOf(text));
  return line.startsWith('>')
    ? outdented({ text: withoutTabs(line.slice(1)), at }, 1)
    : { text: line, at };
};

function readQuote(lines: readonly Line[]): Read {
  const parts = readBlocks(lines.map(quoted), { inside: 'quote', depth: 0 });
  const content = parts.length > 0 ? parts.map(({ node }) => node) : [EMPTY];
  return { line: lines[0].at, node: { type: 'blockquote', content }, ...foundIn(parts) };
}

/** Up to the fence that closes it, or up to the end as every reader of Markdown does. */
function endOfCode(lines: readonly Line[], from: number): number {
  const [fence] = /^(?:`+|~+)/.exec(trimmed(lines[from].text)) as RegExpExecArray;
  const closes = (text: string) => text.startsWith(fence) && text.split(fence[0]).join('') === '';
  let at = from + 1;
  while (at < lines.length && !closes(trimmed(lines[at].text))) {
    at += 1;
  }
  return Math.min(at + 1, lines.length);
}

const EMPTY = { type: 'paragraph' };
const MAX_BLOCKS = mostOf(EMPTY);
const MAX_ITEMS = mostOf({ type: 'listItem', content: [EMPTY] });

const findList: Find = (lines, from) => {
  const list = listAt(lines, from);
  const read = ({ depth }: Place) => {
    if (depth >= MAX_LIST_DEPTH || list.items.length > MAX_ITEMS) {
      const tooDeep = depth >= MAX_LIST_DEPTH;
      return refused(lines[from].at, tooDeep ? SAY.tooDeep : SAY.tooLong);
    }
    return readList(lines, list, (item) => readBlocks(item, { inside: 'list', depth: depth + 1 }));
  };
  return { end: list.end, read };
};

const KINDS: Record<StartKind, Find> = {
  code: kind(endOfCode, ([{ at }]) => refused(at, SAY.code)),
  reference: kind(oneLine, ([{ at }]) => refused(at, SAY.reference)),
  rule: kind(oneLine, ([{ at }]) => ({
    line: at,
    node: { type: 'horizontalRule' },
    problems: [],
    notes: [],
  })),
  media: kind(oneLine, ([{ text, at }]) => readMedia(trimmed(text), at)),
  heading: kind(endOfHeading, readHeading),
  paragraph: kind(endOfParagraph, readParagraph),
  quote: kind(endOfQuote, readQuote),
  list: findList,
};

const ANYWHERE: StartKind[] = ['paragraph', 'code', 'reference'];
/** What else a list and a quote can hold, and what is said about the rest. */
const HOLDS = {
  list: { kinds: new Set<StartKind>([...ANYWHERE, 'list']), message: SAY.inList },
  quote: { kinds: new Set<StartKind>(ANYWHERE), message: SAY.inQuote },
};

function readBlocks(lines: readonly Line[], place: Place): Read[] {
  const holds = place.inside === 'page' ? undefined : HOLDS[place.inside];
  const reads: Read[] = [];
  let at = 0;
  while (at < lines.length) {
    if (isBlank(lines[at].text)) {
      at += 1;
      continue;
    }
    if (reads.length > MAX_BLOCKS) {
      return [...reads, refused(lines[at].at, SAY.tooLong)];
    }
    const start = startOf(lines[at].text);
    const { end, read } = KINDS[start](lines, at);
    const fits = !holds || holds.kinds.has(start);
    reads.push(fits ? read(place) : refused(lines[at].at, holds.message));
    at = end;
  }
  return reads;
}

/** Every block of a page, in order, each with what is wrong in it. */
export const pageReads = (lines: readonly Line[]): Read[] =>
  readBlocks(lines, { inside: 'page', depth: 0 });
