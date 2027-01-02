'use client';

import type { JSX } from 'react';
import { ownZone, timeText, zoneText } from './session-time';
import { useIsClient } from './useIsClient';

export interface SessionTimeProps {
  startsAt: string;
  endsAt: string;
}

/**
 * When a date is, in the reader's own time zone, with the zone named. The server draws it in UTC;
 * the browser draws it again in the zone it is in.
 */
export function SessionTime({ startsAt, endsAt }: SessionTimeProps): JSX.Element {
  const zone = useIsClient() ? ownZone() : 'UTC';
  return (
    <time dateTime={startsAt}>
      {timeText({ startsAt, endsAt }, zone)} ({zoneText(zone)})
    </time>
  );
}
