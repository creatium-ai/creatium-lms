export interface OpeningLook {
  /** "5 Jan", as the whole admin area writes a day. Else "Jan 5", as learners read one. */
  dayFirst?: boolean;
  /** Without "today at" and "tomorrow at", which depend on the reader's clock. */
  plain?: boolean;
  now?: Date;
  /** The reader's own when it is left out. */
  timeZone?: string;
}

/** The day of a moment on a reader's calendar, as "2027-01-05". */
const dayOf = (date: Date, timeZone: string | undefined): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone, dateStyle: 'short' }).format(date);

const nextDay = (day: string): string => {
  const next = new Date(`${day}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, day.length);
};

/** The word for a day that is so near that its hour matters. */
function nearOf(day: string, today: string): string | null {
  if (day === today) {
    return 'today';
  }
  return day === nextDay(today) ? 'tomorrow' : null;
}

/** When something opens: "Jan 5", "Jan 5, 2028" in another year, or "tomorrow at 9:00 AM". */
export function openingDay(iso: string, look: OpeningLook = {}): string {
  const { dayFirst = false, plain = false, now = new Date(), timeZone } = look;
  const date = new Date(iso);
  const [day, today] = [dayOf(date, timeZone), dayOf(now, timeZone)];
  const near = plain ? null : nearOf(day, today);
  if (near) {
    const clock = { timeZone, hour: 'numeric', minute: '2-digit' } as const;
    return `${near} at ${new Intl.DateTimeFormat('en-US', clock).format(date)}`;
  }
  const isThisYear = day.slice(0, 4) === today.slice(0, 4);
  return new Intl.DateTimeFormat(dayFirst ? 'en-GB' : 'en-US', {
    timeZone,
    day: 'numeric',
    month: 'short',
    year: isThisYear ? undefined : 'numeric',
  }).format(date);
}
