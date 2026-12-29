export const EDIT_WITH = {
  title: (names: string): string => `Edit with ${names}`,
  lead: 'Connect once, then ask for changes. Publishing stays here.',
  /** The same for a published course. */
  leadLive: 'Connect once, then ask for changes. Each one waits here until you press Apply.',
  done: 'Done',
} as const;

/** Quotes in a name become single ones, so that the pair around it still shows where it ends. */
const insideQuotes = (name: string): string =>
  name.replace(/“|(?<=^|[\s([])"/g, '‘').replace(/["”]/g, '’');

/** Something to ask of an assistant, about a lesson that the course has. */
export const exampleFor = (title: string, lessons: number): string =>
  `Make lesson ${Math.min(lessons, 2)} of “${insideQuotes(title)}” shorter`;
