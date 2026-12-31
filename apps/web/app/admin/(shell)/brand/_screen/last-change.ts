import type { BrandLook, LearnerThemeId } from '@open-lms/contracts';
import type { Choice, Part } from './brand-parts';

/** What saves itself: a choice that can be put back exactly. */
export type SavesItself = 'look' | 'theme';

type Field = keyof BrandLook | 'theme';
type Moves = Partial<Record<Field, { from: string; to: string }>>;

/** The change that Undo takes back. One visit to the color picker is one change. */
export interface LastChange {
  of: SavesItself;
  visit: number;
  moves: Moves;
}

const valuesOf = ({ look, theme }: Choice): Record<Field, string> => ({ ...look, theme });
const fieldsOf = ({ of, colors }: Part): Field[] =>
  of === 'theme' ? ['theme'] : (Object.keys(colors ?? {}) as Field[]);

/** Adds what was just saved. Nothing is left once the same visit ends where it began. */
export function withSaved(
  last: LastChange | undefined,
  { of, visit }: Pick<LastChange, 'of' | 'visit'>,
  part: Part,
  [before, now]: readonly [Choice, Choice],
): LastChange | undefined {
  const moves: Moves = last?.of === of && last.visit === visit ? { ...last.moves } : {};
  for (const field of fieldsOf(part)) {
    const from = moves[field]?.from ?? valuesOf(before)[field];
    const to = valuesOf(now)[field];
    moves[field] = { from, to };
    if (from === to) {
      delete moves[field];
    }
  }
  return Object.keys(moves).length > 0 ? { of, visit, moves } : undefined;
}

/** The choice from before it. What someone else changed since stays as they have it. */
export function takenBack({ moves }: LastChange, inUse: Choice): Pick<Choice, 'look' | 'theme'> {
  const now = valuesOf(inUse);
  const back = (field: Field): string => {
    const move = moves[field];
    return move?.to === now[field] ? move.from : now[field];
  };
  return {
    look: { mainColor: back('mainColor'), accentColor: back('accentColor') },
    theme: back('theme') as LearnerThemeId,
  };
}
