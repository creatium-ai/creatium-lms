'use client';

import type { MyCalendarEntry } from '@open-lms/contracts';
import { ChevronLeftIcon } from '@open-lms/maker-ui';
import { useId, type JSX } from 'react';
import { utcDay } from '../../../_ui/event-time';
import { ownZone, zoneText } from '../../../_ui/session-time';
import { useIsClient } from '../../../_ui/useIsClient';
import { ShellLink } from '../../../admin/_ui/parts';
import { CALENDAR_TITLE, coursePath, LEARNER_HOME, SETTINGS_PATH } from '../../_ui/routes';
import { hasTimes, monthsOf, type Month, type Row } from './months';
import styles from './agenda.module.css';

function More({ entry }: { entry: MyCalendarEntry }): JSX.Element | null {
  if (entry.kind === 'due') {
    return (
      <ShellLink className={styles.open} href={coursePath(entry.id)}>
        Open course
      </ShellLink>
    );
  }
  return entry.link ? (
    <a className={styles.open} href={entry.link} target="_blank" rel="noreferrer">
      Open link
    </a>
  ) : null;
}

function Entry({ row }: { row: Row }): JSX.Element {
  const { entry, day, weekday, date, time } = row;
  const event = entry.kind === 'event' ? entry : null;
  return (
    <li className={styles.row}>
      <time className={styles.day} dateTime={day}>
        <span>{weekday}</span> <b>{date}</b>
      </time>
      <div className={styles.words}>
        <h3>{entry.title}</h3>
        <p>{event?.place ? `${time}, ${event.place}` : time}</p>
        {event?.note ? <p className={styles.note}>{event.note}</p> : null}
        <More entry={entry} />
      </div>
    </li>
  );
}

function MonthPart({ name, rows }: Month): JSX.Element {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <h2 id={id}>{name}</h2>
      <ul className={styles.card}>
        {rows.map((row) => (
          <Entry key={`${row.entry.kind} ${row.entry.id}`} row={row} />
        ))}
      </ul>
    </section>
  );
}

/** When courses are due, and the company's events, in one list by month. */
export function Agenda({ items }: { items: readonly MyCalendarEntry[] }): JSX.Element {
  // The server does not know the reader's zone, so it draws in UTC and the browser draws again.
  const zone = useIsClient() ? ownZone() : 'UTC';
  const months = monthsOf(items, { zone, today: utcDay(Date.now()) });
  return (
    <div className={styles.agenda}>
      <ShellLink className={styles.back} href={LEARNER_HOME} aria-label="Back to Home">
        <ChevronLeftIcon size={20} />
      </ShellLink>
      <h1>{CALENDAR_TITLE}</h1>
      {months.length === 0 ? <p className={styles.empty}>Nothing coming up</p> : null}
      {months.map((month) => (
        <MonthPart key={month.name} {...month} />
      ))}
      <p className={styles.foot}>
        {hasTimes(items) ? <span>Times are in {zoneText(zone)}.</span> : null}
        <ShellLink href={SETTINGS_PATH}>Add this to your own calendar</ShellLink>
      </p>
    </div>
  );
}
