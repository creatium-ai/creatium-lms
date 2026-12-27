import { sameText, type UnitName } from '@open-lms/db';

/** The team a cell names, or why it cannot be told. */
export type FindTeam = (typed: string) => { id: string } | 'unknown_team' | 'ambiguous_team';

const STEP = '>';

interface Team {
  id: string;
  /** Its name, and the name of each unit above it on the way up. */
  line: readonly string[];
}

const isSpelled = (name: string, step: string): boolean =>
  name.toLowerCase() === step.trim().toLowerCase();

/**
 * Teams from before can differ only in what nobody sees, such as a second space. Of those, the one
 * spelled as typed is meant, at each step where one of them is.
 */
function spelledAs(teams: readonly Team[], steps: readonly string[]): readonly Team[] {
  const telling = steps
    .map(
      (step, at) =>
        ({ line }: Team) =>
          isSpelled(line[at], step),
    )
    .filter((isAsTyped) => teams.some(isAsTyped));
  return teams.filter((team) => telling.every((isAsTyped) => isAsTyped(team)));
}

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

  const lineOf = ({ name, parentId }: UnitName): string[] => {
    const above = byId.get(parentId ?? '');
    return [name, ...(above ? lineOf(above) : [])];
  };
  /** `steps`: from the team up. */
  const named = (steps: readonly string[]): Team[] =>
    (byName.get(sameText(steps[0])) ?? [])
      .map((unit) => ({ id: unit.id, line: lineOf(unit) }))
      .filter(({ line }) =>
        steps.every((step, at) => at < line.length && sameText(line[at]) === sameText(step)),
      );

  return (typed) => {
    const whole = named([typed]);
    const steps = whole.length > 0 ? [typed] : typed.split(STEP).reverse();
    const found = whole.length > 0 ? whole : named(steps);
    if (found.length === 0) {
      return 'unknown_team';
    }
    const [team, another] = found.length === 1 ? found : spelledAs(found, steps);
    return team && !another ? { id: team.id } : 'ambiguous_team';
  };
}
