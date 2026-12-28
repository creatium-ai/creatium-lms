/** Offer each parent before its first child, even when no course is filed directly under it. */
export function categoryPaths(names: readonly string[]): string[] {
  const paths = new Map<string, string>();
  for (const name of names) {
    let path = '';
    for (const part of name.split(' / ')) {
      path = path ? `${path} / ${part}` : part;
      // A filter is trimmed in the address. Never offer a prefix that would change there.
      if (path !== path.trimEnd()) {
        continue;
      }
      const key = path.toLowerCase();
      path = paths.get(key) ?? path;
      paths.set(key, path);
    }
  }
  return [...paths.values()];
}
