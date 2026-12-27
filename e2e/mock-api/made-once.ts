// As the API: a try sent again under its key writes nothing and answers what the first one made.
const made = new Map<string, string>();

export function madeOnce<T extends { id: string }>(
  known: readonly T[],
  asked: string | undefined,
  make: () => T,
): T {
  const before = asked === undefined ? undefined : made.get(asked);
  const there = known.find(({ id }) => id === before);
  if (there) {
    return there;
  }
  const item = make();
  if (asked !== undefined) {
    made.set(asked, item.id);
  }
  return item;
}
