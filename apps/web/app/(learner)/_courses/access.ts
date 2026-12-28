/** When a person's access to a course ends, and whether it has: the server says so. */
export interface Access {
  endsAt: string;
  ended: boolean;
}

/** Null without an end, and from a server that has none yet. */
export const accessOf = ({
  endsAt,
  ended = false,
}: {
  endsAt?: string;
  ended?: boolean;
}): Access | null => (endsAt === undefined ? null : { endsAt, ended });

// In UTC, as due days are: everyone reads the day that was chosen.
const DAY = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
const SHORT_DAY = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});

export const accessWords = ({ endsAt, ended }: Access): string =>
  `${ended ? 'Your access ended on' : 'Open until'} ${DAY.format(new Date(endsAt))}`;

/** For someone who was in the course when it closed. The day is left out while it is not known. */
export function endedWords(endsAt: string | undefined, now = Date.now()): string {
  const known = endsAt !== undefined && Date.parse(endsAt) <= now;
  const day = known ? ` on ${SHORT_DAY.format(new Date(endsAt))}` : '';
  return `Your access ended${day}.`;
}

export const closedWords = (endsAt: string | undefined): string =>
  `${endedWords(endsAt)} What you did before then is saved.`;
