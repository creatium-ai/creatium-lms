import { PageDoc, type PageBlock } from '@open-lms/contracts';

/** Parts that follow each other and are in the same place: in both, or in one of the two only. */
export interface Stretch {
  from: 'both' | 'version' | 'now';
  blocks: PageBlock[];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The editor, the server and the database each put the names of a part in an order of their own. */
const inOrder = (_name: string, value: unknown): unknown =>
  isRecord(value)
    ? Object.fromEntries(Object.entries(value).sort(([one], [other]) => (one < other ? -1 : 1)))
    : value;

const keysOf = (doc: PageDoc): string[] => {
  const read = PageDoc.safeParse(doc);
  return (read.success ? read.data : doc).content.map((block) => JSON.stringify(block, inOrder));
};

/** How many parts both still share, from each place on in the one and in the other. */
function sharedFrom(was: readonly string[], now: readonly string[]) {
  const table = Array.from({ length: was.length + 1 }, () => new Uint16Array(now.length + 1));
  const at = (i: number, j: number): number => table[i]?.[j] ?? 0;
  for (let i = was.length - 1; i >= 0; i -= 1) {
    const row = table[i];
    for (let j = now.length - 1; row && j >= 0; j -= 1) {
      row[j] = was[i] === now[j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1));
    }
  }
  return at;
}

function add(stretches: Stretch[], from: Stretch['from'], block: PageBlock | undefined): void {
  const last = stretches.at(-1);
  if (block && last?.from === from) {
    last.blocks.push(block);
  } else if (block) {
    stretches.push({ from, blocks: [block] });
  }
}

/** Both pages in one, in reading order. What was changed is there twice: as it was, then as it is. */
export function changesIn(version: PageDoc, now: PageDoc): Stretch[] {
  const [was, is] = [keysOf(version), keysOf(now)];
  const shared = sharedFrom(was, is);
  const stretches: Stretch[] = [];
  let [i, j] = [0, 0];
  while (i < was.length || j < is.length) {
    if (was[i] === is[j]) {
      add(stretches, 'both', version.content[i]);
      i += 1;
      j += 1;
    } else if (j === is.length || (i < was.length && shared(i + 1, j) >= shared(i, j + 1))) {
      add(stretches, 'version', version.content[i]);
      i += 1;
    } else {
      add(stretches, 'now', now.content[j]);
      j += 1;
    }
  }
  return stretches;
}
