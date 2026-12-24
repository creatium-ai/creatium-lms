/** The text area as lines. Tabs and runs of spaces, as pasted from a list, become one space. */
export const linesOf = (typed: string): string[] =>
  typed.split(/\r\n|\r|\n/).map((line) => line.replace(/\s+/g, ' ').trim());

export const textOf = (objectives: readonly string[] = []): string => objectives.join('\n');
