const isSame = (one: unknown, other: unknown): boolean =>
  JSON.stringify(one) === JSON.stringify(other);

/**
 * The fields of `mine` that differ from what the form opened with, or from a save that got no
 * answer. Such a save may be stored, so a field that was typed back to the old value is sent too.
 */
export const fieldsToSend = <T extends object>(
  mine: T,
  opened: T,
  lost: readonly T[],
): (keyof T)[] =>
  (Object.keys(mine) as (keyof T)[]).filter((field) =>
    [opened, ...lost].some((one) => !isSame(mine[field], one[field])),
  );
