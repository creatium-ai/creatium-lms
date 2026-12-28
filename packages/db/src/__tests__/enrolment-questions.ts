// Counts the places where the source of one file asks whether an enrolment still stands. The table
// can go by another name there, in SQL or in the code.

const SQL_WORDS = 'as|on|where|join|left|right|inner|full|cross|for|set|using|order|group|limit';

/** Each way to give enrolments another name. The first group is the name. */
const OTHER_NAMES = [
  // `from enrolments held`, also with `as` and with the table filled in.
  new RegExp(
    String.raw`\b(?:from|join)\s+(?:enrolments|\$\{enrolments\})\s+(?:as\s+)?(?!(?:${SQL_WORDS})\b)([a-z_]\w*)`,
    'gi',
  ),
  // `const held = alias(enrolments, …)` or `const table = enrolments`.
  /\b(\w+)\s*=\s*(?:alias\(\s*)?(?:schema\.)?enrolments\b(?!\.)/g,
  // `db.query.enrolments.findMany({ where: (row, …) => … })`.
  /\.query\.enrolments\.find\w+\(\{\s*where:\s*\(\s*(\w+)/g,
];

/**
 * `from enrolments where removed_at is null`: the column has no name before it. Only as far as the
 * SQL of that template goes, where a column of another table there is counted too.
 */
const BARE =
  /\b(?:from|join|update)\s+(?:enrolments|\$\{(?:schema\.)?enrolments\})(?=\s+(?:where|set|on)\b|\s*,)[^`]*?(?<![.\w}])removed_at\s+is\s+null\b/gi;

export function questionsIn(text: string): number {
  const found = OTHER_NAMES.flatMap((way) => [...text.matchAll(way)].map(([, name]) => name));
  // `e` is what SQL calls it almost everywhere, also in a part that is written elsewhere.
  const names = [...new Set(['enrolments', 'e', ...found])].join('|');
  const stands = new RegExp(String.raw`\b(?:${names})(?:\.|\}\.)(?:removedAt|removed_at)\b`, 'g');
  return (text.match(stands)?.length ?? 0) + (text.match(BARE)?.length ?? 0);
}
