import { LINE_ATTRS, pageBlocks } from '../markdown/blocks.js';
import { toNode } from '../markdown/nodes.js';
import { partOf } from '../markdown/part.js';
import { pageReads } from './blocks.js';
import { toLines } from './lines.js';
import { type Node } from './read.js';
import { sameLines, type TextLine, toLine } from './same-lines.js';
import { type Placed } from './unseen.js';

type Look = Record<string, unknown>;

const LINES = new Set(['paragraph', 'heading']);

/** Each paragraph and heading, also those in lists and quotes, in the order they are read. */
function linesIn(value: unknown): Node[] {
  const { type, content } = toNode(value);
  return LINES.has(type) ? [value as Node] : content.flatMap(linesIn);
}

function lookOf(line: unknown): Look | undefined {
  const { attrs } = toNode(line);
  const set = LINE_ATTRS.filter((name) => attrs[name] !== null && attrs[name] !== undefined);
  return set.length > 0 ? Object.fromEntries(set.map((name) => [name, attrs[name]])) : undefined;
}

/** The lines of old blocks as an assistant reads them, each with where it stands. */
const readLines = (old: readonly unknown[]): (TextLine & { look?: Look })[] =>
  pageBlocks({ content: old }).flatMap((markdown, at) => {
    const looks = linesIn(old[at]).map(lookOf);
    return pageReads(toLines(partOf([markdown], 0).markdown))
      .flatMap(({ node }) => linesIn(node))
      .map((node, index) => ({ ...toLine(node), look: looks[index] }));
  });

/**
 * Markdown has no words for where a line stands: in the middle, further in, with more space. So
 * each line that is written anew gets this from the old line it stands for.
 */
export function withLooks(placed: readonly Placed[], old: readonly unknown[]): void {
  const putBack = new Set(placed.flatMap(({ block, putBack: is }) => (is ? [block] : [])));
  const rest = old.filter((block) => !putBack.has(block));
  if (!rest.flatMap(linesIn).some(lookOf)) {
    return;
  }
  const before = readLines(rest);
  const now = placed.flatMap((one) => (one.putBack ? [] : linesIn(one.block))).map(toLine);
  for (const [at, from] of sameLines(now, before)) {
    const { look } = before[from];
    if (look) {
      now[at].node.attrs = { ...now[at].node.attrs, ...look };
    }
  }
}
