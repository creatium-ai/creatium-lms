/** What takes a lock that others wait behind, and the table it is on. */
const CHANGES = new RegExp(
  [
    /\balter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?(?<altered>[\w".]+)/,
    /\bcreate\s+(?:unique\s+)?index\s+(?:if\s+not\s+exists\s+)?[\w"]+\s+on\s+(?:only\s+)?(?<indexed>[\w".]+)/,
    /\btrigger\s+(?:if\s+exists\s+)?[\w"]+\s[^;$]*?\bon\s+(?<watched>[\w".]+)/,
    /\bdrop\s+table\s+(?:if\s+exists\s+)?(?<dropped>[\w".]+)/,
    /\bdrop\s+index\s+(?:if\s+exists\s+)?(?<unindexed>[\w".]+)/,
    /\block\s+table\s+(?:only\s+)?(?<locked>[\w".]+)/,
    /\bcreate\s+table\s+(?:if\s+not\s+exists\s+)?(?<made>[\w".]+)/,
    /\bset\s+local\s+lock_timeout\s*(?:=|to)\s*(?<limit>'[^']*'|\w+)/,
  ]
    .map(({ source }) => source)
    .join('|'),
  'gi',
);

/** These wait for as long as it takes. */
const NO_LIMIT = /^(?:default|'?0\D*'?)$/i;

const withoutComments = (sql: string): string =>
  sql.replace(/\/\*[\s\S]*?\*\//g, '').replace(/--.*$/gm, '');

const nameOf = (given: string): string =>
  given
    .replaceAll('"', '')
    .replace(/^public\./i, '')
    .toLowerCase();

/**
 * The tables, or the index it drops, that a migration changes while nothing limits how long it
 * waits for them. A table it makes itself is left out: nobody else uses that yet.
 */
export function changedWithoutLimit(migration: string): string[] {
  const made = new Set<string>();
  const found = new Set<string>();
  let limited = false;
  for (const { groups = {} } of withoutComments(migration).matchAll(CHANGES)) {
    const { made: table, limit, ...changes } = groups;
    if (limit) {
      limited = !NO_LIMIT.test(limit);
    } else if (table) {
      made.add(nameOf(table));
    } else {
      const changed = nameOf(Object.values(changes).find(Boolean) ?? '');
      if (!limited && !made.has(changed)) {
        found.add(changed);
      }
    }
  }
  return [...found];
}
