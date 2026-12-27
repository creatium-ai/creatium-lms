import { sameText, type UnitName } from '@open-lms/db';

/** The team a cell names, or why it cannot be told. */
export type FindTeam = (typed: string) => { id: string } | 'unknown_team' | 'ambiguous_team';

const STEP = '>';

/**
 * Finds teams by name, whatever the letter case. A name that several have is told apart by those
 * above it: "Sales > North". Names are read once, so a file of thousands asks nothing more.
 */
export function teamFinder(units: readonly UnitName[]): FindTeam {
  const byId = new Map(units.map((unit) => [unit.id, unit]));
  const byName = new Map<string, UnitName[]>();
  for (const unit of units) {
    const name = sameText(unit.name);
    byName.set(name, [...(byName.get(name) ?? []), unit]);
  }

  const isBelow = (unit: UnitName, above: readonly string[]): boolean => {
    let current: UnitName | undefined = unit;
    return above.every((name) => {
      current = byId.get(current?.parentId ?? '');
      return current !== undefined && sameText(current.name) === name;
    });
  };
  const named = (typed: string): UnitName[] => {
    const whole = byName.get(sameText(typed));
    if (whole) {
      return whole;
    }
    const [name, ...above] = typed.split(STEP).map(sameText).reverse();
    return above.length === 0
      ? []
      : (byName.get(name) ?? []).filter((unit) => isBelow(unit, above));
  };

  return (typed) => {
    const [team, another] = named(typed);
    if (!team) {
      return 'unknown_team';
    }
    return another ? 'ambiguous_team' : { id: team.id };
  };
}
