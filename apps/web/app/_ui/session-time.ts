interface Times {
  startsAt: string;
  endsAt: string;
}

const LOCALE = 'en-US';
const DAY = { weekday: 'short', month: 'short', day: 'numeric' } as const;
const CLOCK = { hour: 'numeric', minute: '2-digit' } as const;

const inZone = (options: Intl.DateTimeFormatOptions, timeZone: string) =>
  new Intl.DateTimeFormat(LOCALE, { ...options, timeZone });

/** "Europe/Berlin" as people say it: "Berlin time". A zone without a place keeps its name. */
export function zoneText(timeZone: string): string {
  const place = timeZone.includes('/') ? timeZone.split('/').at(-1) : undefined;
  return place && !timeZone.startsWith('Etc/') ? `${place.replaceAll('_', ' ')} time` : timeZone;
}

/** "Tue, May 4, 2027, 10:00 AM to 12:00 PM", with the second day only when it is another one. */
export function timeText({ startsAt, endsAt }: Times, timeZone: string): string {
  const [start, end] = [new Date(startsAt), new Date(endsAt)];
  const day = inZone({ ...DAY, year: 'numeric' }, timeZone);
  const clock = inZone(CLOCK, timeZone);
  const isSameDay = day.format(start) === day.format(end);
  const until = isSameDay ? clock.format(end) : `${day.format(end)}, ${clock.format(end)}`;
  return `${day.format(start)}, ${clock.format(start)} to ${until}`;
}

/** The reader's own zone, which only the browser knows. */
export const ownZone = (): string => new Intl.DateTimeFormat().resolvedOptions().timeZone;
