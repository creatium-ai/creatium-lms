import { useIsClient } from '../_ui/useIsClient';
import { dayText, type DayLook, type DayText } from './copy';

/** The day of a moment for the reader. The server does not know their time zone, so it says UTC. */
export function useDayText({ dayFirst }: Pick<DayLook, 'dayFirst'> = {}): DayText {
  const isClient = useIsClient();
  return (at) => dayText(at, { dayFirst, timeZone: isClient ? undefined : 'UTC' });
}
