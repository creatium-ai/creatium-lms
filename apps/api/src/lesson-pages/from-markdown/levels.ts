import { PAGE_HEADING_LEVELS } from '@open-lms/contracts';
import { SAY } from './messages.js';
import { type Read, refused } from './read.js';

const [FIRST, SECOND] = PAGE_HEADING_LEVELS;

const levelOf = ({ node }: Read): number | undefined =>
  node.type === 'heading' ? (node.attrs?.level as number) : undefined;

/**
 * A page has two levels of headings under its title. `#` can only be the first of them when `##`
 * is not used for it already, and what is deeper than the second is one of the second.
 */
export function withPageLevels(reads: readonly Read[]): Read[] {
  const usesFirst = reads.some((read) => levelOf(read) === FIRST);
  return reads.map((read) => {
    const level = levelOf(read);
    if (level === undefined) {
      return read;
    }
    if (level < FIRST && usesFirst) {
      return refused(read.line, SAY.topHeading);
    }
    const kept = Math.min(Math.max(level, FIRST), SECOND);
    return { ...read, node: { ...read.node, attrs: { level: kept } } };
  });
}
