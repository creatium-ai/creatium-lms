/** Far deeper than content nests its data, and far from where JSON runs the server out of stack. */
export const MAX_NESTING = 500;

export const TOO_DEEP = `It must not be nested more than ${MAX_NESTING} levels deep`;

const isNest = (value: unknown): value is object => typeof value === 'object' && value !== null;

/** Whether lists and objects go too deep. Goes level by level: recursion has the same limit. */
export function isTooDeep(value: unknown): boolean {
  let level = [value].filter(isNest);
  for (let depth = 0; depth < MAX_NESTING && level.length > 0; depth += 1) {
    level = level.flatMap((nest): unknown[] => Object.values(nest)).filter(isNest);
  }
  return level.length > 0;
}
