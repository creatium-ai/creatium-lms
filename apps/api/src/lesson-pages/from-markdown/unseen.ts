import { pageBlocks } from '../markdown/blocks.js';
import { partOf } from '../markdown/part.js';
import { pageReads } from './blocks.js';
import { toLines } from './lines.js';
import { sayUnseen } from './messages.js';
import { type Problem, type Read } from './read.js';

/** A block for the page: one that was read, or one of the old page as it is kept there. */
export interface Placed {
  line: number;
  block: unknown;
  putBack: boolean;
}

interface Unseen {
  block: unknown;
  /** Counted from 1, as people do. */
  number: number;
  note: string;
}

const NOTE_END = ', kept as it is]';

const noteOf = ({ notes }: Read): string => notes.join('');
/** What was read says the same however it was written, with `*` or with `-`. */
const keyOf = ({ node }: Read): string => JSON.stringify(node);

/** The old blocks an assistant was not shown whole, by how they read. */
function unseenIn(old: readonly unknown[]): Map<string, Unseen[]> {
  const unseen = new Map<string, Unseen[]>();
  pageBlocks({ content: old }).forEach((markdown, at) => {
    const shown = partOf([markdown], 0).markdown;
    if (!shown.includes(NOTE_END)) {
      return;
    }
    const [read] = pageReads(toLines(shown));
    if (read.notes.length > 0) {
      const key = keyOf(read);
      const same = unseen.get(key) ?? [];
      same.push({ block: old[at], number: at + 1, note: noteOf(read) });
      unseen.set(key, same);
    }
  });
  return unseen;
}

interface Missing {
  note: string;
  numbers: number[];
  count: number;
}

const missingFrom = (
  unseen: ReadonlyMap<string, Unseen[]>,
  used: ReadonlyMap<string, number>,
): Missing[] =>
  [...unseen].map(([key, blocks]) => ({
    note: blocks[0].note,
    numbers: blocks.map(({ number }) => number),
    count: blocks.length - (used.get(key) ?? 0),
  }));

/** What to say of parts whose notes match no old block, and of old blocks that no note matches. */
function mismatches(
  strays: readonly Read[],
  missing: Missing[],
  isKnown: (read: Read) => boolean,
  lastLine: number,
): Problem[] {
  const said = strays.map((read): Problem => {
    const note = noteOf(read);
    const changed = missing.find((one) => one.count > 0 && one.note === note);
    if (changed) {
      // One sentence for both: the part that was changed is the one that is missing.
      changed.count -= 1;
      return { line: read.line, message: sayUnseen.changed(note) };
    }
    const say = isKnown(read) ? sayUnseen.twice : sayUnseen.nothing;
    return { line: read.line, message: say(note) };
  });
  const gone = missing.filter(({ count }) => count > 0);
  return [
    ...said,
    ...gone.map(({ note, numbers, count }) => ({
      line: lastLine,
      message: sayUnseen.missing(note, numbers, count),
    })),
  ];
}

/**
 * Puts each old block that was not shown whole back where its note stands. Every one of them is
 * either on the page again, untouched, or in the problems.
 */
export function withUnseen(
  reads: readonly Read[],
  old: readonly unknown[],
  lastLine: number,
): { placed: Placed[]; problems: Problem[] } {
  const unseen = unseenIn(old);
  const used = new Map<string, number>();
  const fresh: Read[] = [];

  const placed = reads.map((read): Placed => {
    const key = read.notes.length > 0 ? keyOf(read) : '';
    const count = used.get(key) ?? 0;
    const kept = unseen.get(key)?.[count];
    if (kept) {
      used.set(key, count + 1);
      return { line: read.line, block: kept.block, putBack: true };
    }
    fresh.push(read);
    return { line: read.line, block: read.node, putBack: false };
  });

  const strays = fresh.filter(({ notes }) => notes.length > 0);
  const isKnown = (read: Read) => unseen.has(keyOf(read));
  return {
    placed,
    problems: [
      ...fresh.flatMap(({ problems }) => problems),
      ...mismatches(strays, missingFrom(unseen, used), isKnown, lastLine),
    ],
  };
}
