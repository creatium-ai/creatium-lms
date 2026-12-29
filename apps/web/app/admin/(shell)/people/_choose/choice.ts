import type { PersonStatus } from '@open-lms/contracts';

/** Who is chosen, by id, with the name to say what became of them. It outlives a page. */
export type Chosen = ReadonlyMap<string, string>;

export const NOBODY: Chosen = new Map();

const DEACTIVATED = 'Deactivated, so cannot be chosen';

export const whyNot = ({ status }: { status: PersonStatus }): string | undefined =>
  status === 'deactivated' ? DEACTIVATED : undefined;

interface Row {
  id: string;
  name: string | null;
  email: string;
}

/** The choice as the ticks now are: `ids` holds those of other pages too. */
export function pick(chosen: Chosen, ids: readonly string[], page: readonly Row[]): Chosen {
  const here = new Map(page.map((row) => [row.id, row.name ?? row.email]));
  return new Map(ids.map((id) => [id, chosen.get(id) ?? here.get(id) ?? id]));
}

/** How many are chosen, and how many of them are not on screen. Empty for nobody. */
export function countText(chosen: Chosen, pageIds: readonly string[]): string {
  if (chosen.size === 0) {
    return '';
  }
  const here = pageIds.filter((id) => chosen.has(id)).length;
  const away = chosen.size - here;
  if (away === 0) {
    return `${chosen.size} chosen`;
  }
  const where = chosen.size === 1 && away === 1 ? 'on another page' : `${away} on other pages`;
  return `${chosen.size} chosen, ${where}`;
}
