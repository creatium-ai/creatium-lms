import type { JSX } from 'react';

/** "Your group: Morning class". Nothing for who is in none. */
export const yourGroups = (groups: readonly string[] = []): string | null =>
  groups.length === 0
    ? null
    : `${groups.length === 1 ? 'Your group' : 'Your groups'}: ${groups.join(', ')}`;

/** The learner's own groups in the course. Who else is in them is never said. */
export function YourGroups({ groups }: { groups?: readonly string[] }): JSX.Element | null {
  const text = yourGroups(groups);
  return text === null ? null : <p>{text}</p>;
}
