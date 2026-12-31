'use client';

import type { JSX } from 'react';
import { useIsClient } from '../../../../../_ui/useIsClient';

const TIME = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } as const;
const shapeOf = (parts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', parts);

function shapesOf(time: Intl.DateTimeFormatOptions) {
  const day = { ...time, day: 'numeric', month: 'short' } as const;
  const full = { ...day, year: 'numeric' } as const;
  return {
    today: shapeOf(time),
    thisYear: shapeOf(day),
    here: shapeOf(full),
    utc: shapeOf({ ...full, timeZone: 'UTC' }),
  };
}

const byMinute = shapesOf(TIME);
const bySecond = shapesOf({ ...TIME, second: '2-digit' });
const utcTime = shapeOf({ ...TIME, timeZone: 'UTC' });

function shapeFor(
  moment: Date,
  now: Date,
  shapes: ReturnType<typeof shapesOf>,
): Intl.DateTimeFormat {
  if (moment.toDateString() === now.toDateString()) {
    return shapes.today;
  }
  return moment.getFullYear() === now.getFullYear() ? shapes.thisYear : shapes.here;
}

/**
 * A moment on the reader's own clock, without the date when it is today or the year when it is
 * this one. The server does not know that clock, so it says UTC.
 */
export function useWhen(at: string, showSeconds = false): string {
  const isClient = useIsClient();
  const moment = new Date(at);
  const shapes = showSeconds ? bySecond : byMinute;
  return isClient
    ? shapeFor(moment, new Date(), shapes).format(moment)
    : `${shapes.utc.format(moment)} UTC`;
}

/** The same, for a machine to read too. */
export function When({ at, showSeconds }: { at: string; showSeconds?: boolean }): JSX.Element {
  return <time dateTime={at}>{useWhen(at, showSeconds)}</time>;
}

/** Only the time, for a record that stands under its day. */
export function ClockTime({ at }: { at: string }): JSX.Element {
  const isClient = useIsClient();
  const moment = new Date(at);
  const text = isClient ? byMinute.today.format(moment) : `${utcTime.format(moment)} UTC`;
  return <time dateTime={at}>{text}</time>;
}
