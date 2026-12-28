/**
 * The rows of the next page that a growing list does not show yet. A row that moved down while the
 * list was read, as after a new name, comes a second time.
 */
export function notYetIn<T>(
  shown: readonly T[],
  page: readonly T[],
  keyOf: (row: T) => string,
): T[] {
  const keys = new Set(shown.map(keyOf));
  return page.filter((row) => !keys.has(keyOf(row)));
}
