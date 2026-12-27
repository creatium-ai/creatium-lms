'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition, type JSX } from 'react';
import type { SettingsProps } from '../types';
import { CALENDAR_COPY as COPY } from './calendar-copy';
import { CalendarLink } from './CalendarLink';
import { useLook } from './look';
import { Press } from './Press';
import styles from './calendar-link.module.css';

/** Said on its own card: the rest of the page does not need the calendar. */
function NotLoaded({ onAgain }: { onAgain: () => void }): JSX.Element {
  const { myLms: card } = useLook();
  const router = useRouter();
  const [busy, startReading] = useTransition();
  const again = (): void => {
    onAgain();
    startReading(() => router.refresh());
  };
  return (
    <section className={card.panel} aria-label={COPY.title}>
      <div className={card.head}>
        <h2>{COPY.title}</h2>
      </div>
      {/* The words change while it reads, so a second failure is heard as well. */}
      <p role="alert" className={styles.about}>
        {busy ? COPY.reading : COPY.notLoaded}
      </p>
      <div className={styles.actions}>
        <Press label={COPY.again} busy={busy} onPress={again} />
      </div>
    </section>
  );
}

/** The calendar link, or that it could not be read. Nothing where the API has none. */
export function CalendarCard({ calendar }: Pick<SettingsProps, 'calendar'>): JSX.Element | null {
  const [shown, setShown] = useState(calendar);
  const [askedAgain, setAskedAgain] = useState(false);
  // A later read that fails takes nothing away: a link just made could not be shown again.
  if (calendar !== 'failed' && calendar !== shown) {
    setShown(calendar);
  }
  if (shown === undefined) {
    return null;
  }
  return shown === 'failed' ? (
    <NotLoaded onAgain={() => setAskedAgain(true)} />
  ) : (
    <CalendarLink {...shown} takesFocus={askedAgain} />
  );
}
