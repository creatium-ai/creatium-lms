import { indentOf, isBlank, type Line, outdented } from './lines.js';
import { SAY } from './messages.js';
import { foundIn, type Node, type Read } from './read.js';
import { isUnderline, type Marker, markerOf, startOf } from './starts.js';

/** Where an item stands among the lines. */
interface Item {
  marker: Marker;
  from: number;
  to: number;
}

export interface List {
  items: Item[];
  end: number;
}

/** What stands this far in from a marker belongs to its item, also when it does not line up. */
const INSIDE = 2;

const isInside = (text: string, { indent }: Marker): boolean => indentOf(text) >= indent + INSIDE;

/** Words right under words go on with them, wherever they start. */
export const goesOn = (text: string): boolean =>
  startOf(text) === 'paragraph' && !isUnderline(text);

function endOfItem(lines: readonly Line[], from: number, marker: Marker): number {
  let end = from + 1;
  for (let at = end; at < lines.length; at += 1) {
    const { text } = lines[at];
    if (isBlank(text)) {
      continue;
    }
    if (!isInside(text, marker) && !(at === end && goesOn(text))) {
      break;
    }
    end = at + 1;
  }
  return end;
}

/** The lines of an item as a small page: the marker is gone, and what is under it starts at 0. */
function linesOf([first, ...rest]: readonly Line[], marker: Marker): Line[] {
  const under = rest.find(({ text }) => !isBlank(text) && isInside(text, marker));
  const cut = Math.min(marker.offset, under ? indentOf(under.text) : marker.offset);
  return [{ ...first, text: marker.words }, ...rest.map((line) => outdented(line, cut))];
}

const nextWritten = (lines: readonly Line[], from: number): number => {
  let at = from;
  while (at < lines.length && isBlank(lines[at].text)) {
    at += 1;
  }
  return at;
};

const hasBox = ({ checked }: Marker): boolean => checked !== undefined;

/**
 * After an empty line, a 1 that follows a higher number starts another list. On a page every item
 * of a checklist has a box, so an item without one starts another list too.
 */
const isSameList = (before: Marker, next: Marker, apart: boolean): boolean =>
  before.sign === next.sign &&
  hasBox(before) === hasBox(next) &&
  !(apart && next.number === 1 && (before.number ?? 0) > 1);

/** The items of the list that starts at `from`, and where it ends. */
export function listAt(lines: readonly Line[], from: number): List {
  const items: Item[] = [];
  let end = from;
  let start = from;
  let marker = markerOf(lines[from].text);
  while (marker) {
    end = endOfItem(lines, start, marker);
    items.push({ marker, from: start, to: end });
    start = nextWritten(lines, end);
    const next = start < lines.length ? markerOf(lines[start].text) : undefined;
    marker = next && isSameList(marker, next, start > end) ? next : undefined;
  }
  return { items, end };
}

const typeOf = (marker: Marker): string => {
  if (hasBox(marker)) {
    return 'taskList';
  }
  return marker.number === undefined ? 'bulletList' : 'orderedList';
};

const itemOf = ({ checked }: Marker, reads: readonly Read[]): Node => ({
  ...(checked === undefined ? { type: 'listItem' } : { type: 'taskItem', attrs: { checked } }),
  content: reads.length > 0 ? reads.map(({ node }) => node) : [{ type: 'paragraph' }],
});

export function readList(
  lines: readonly Line[],
  { items }: List,
  readItem: (lines: Line[]) => Read[],
): Read {
  const [{ marker, from }] = items;
  const line = lines[from].at;
  const parts = items.map((item) =>
    readItem(linesOf(lines.slice(item.from, item.to), item.marker)),
  );
  const { problems, notes } = foundIn(parts.map(foundIn));
  const startsElsewhere = marker.number !== undefined && marker.number !== 1;
  return {
    line,
    node: {
      type: typeOf(marker),
      content: parts.map((reads, at) => itemOf(items[at].marker, reads)),
    },
    problems: startsElsewhere ? [{ line, message: SAY.firstNumber }, ...problems] : problems,
    notes,
  };
}
