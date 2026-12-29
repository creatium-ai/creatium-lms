import { KEEPER_COPY } from '../_copy/groups';
import { keptBy } from './rules';

const memberLabel = (source: string) =>
  source === 'directory' ? 'From the directory' : KEEPER_COPY[keptBy(source)].member;

const waysIn = (sources: readonly string[]): string[] => [...new Set(sources.map(memberLabel))];

/** How a person is in a group: more than one source can hold them. */
export const heldBy = (sources: readonly string[]): string => waysIn(sources).join(', ');

/** How a person is in a group in another way than its people usually are; null where they are not. */
export function heldUnlike(groupSource: string, sources: readonly string[]): string | null {
  const [usual] = waysIn([groupSource]);
  return (
    waysIn(sources)
      .filter((way) => way !== usual)
      .join(', ') || null
  );
}
