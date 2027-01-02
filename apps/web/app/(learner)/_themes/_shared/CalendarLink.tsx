'use client';

import type { CalendarLink as Link } from '@open-lms/contracts';
import { ConfirmDialog } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX, type Ref } from 'react';
import { LocalDate } from '../../_courses/LocalDate';
import { CALENDAR_COPY as COPY, QUESTIONS } from './calendar-copy';
import { FreshLink } from './FreshLink';
import { useLook } from './look';
import { Press } from './Press';
import { useCalendarLink, type CalendarLinkState } from './use-calendar-link';
import styles from './calendar-link.module.css';

interface PartProps {
  link: CalendarLinkState;
  /** Where the keyboard goes after a change. */
  next: Ref<HTMLButtonElement>;
}

function About({ since, url }: Pick<CalendarLinkState, 'since' | 'url'>): JSX.Element {
  return (
    <div className={styles.about}>
      {since === null ? <p>{COPY.offer}</p> : null}
      {since === null || url !== null ? null : (
        <p>
          {COPY.since} <LocalDate iso={since} short />
        </p>
      )}
      <p>{COPY.anyone}</p>
    </div>
  );
}

/** A link that was just made is there to be copied, so it offers no other one beside it. */
function Actions({ link, next }: PartProps): JSX.Element {
  const { since, url, busy, ask, make } = link;
  return (
    <div className={styles.actions}>
      {since === null ? (
        <Press ref={next} label={COPY.make} busy={busy} onPress={() => void make()} />
      ) : (
        <>
          {url === null ? (
            <Press ref={next} label={COPY.renew} busy={busy} onPress={() => ask('renew')} />
          ) : null}
          <Press label={COPY.end} busy={busy} onPress={() => ask('end')} />
        </>
      )}
    </div>
  );
}

function Said({ said, problem }: Pick<CalendarLinkState, 'said' | 'problem'>): JSX.Element {
  const { settings } = useLook();
  return (
    <>
      <p role="status" className={`${settings.note} ${styles.said}`}>
        {said}
      </p>
      <p role="alert" className={`${settings.note} ${styles.said}`}>
        {problem}
      </p>
    </>
  );
}

function Question({
  link,
  onConfirm,
}: {
  link: CalendarLinkState;
  onConfirm: () => void;
}): JSX.Element {
  const { asked, busy, cancel } = link;
  return (
    <ConfirmDialog
      {...QUESTIONS[asked ?? 'renew']}
      open={asked !== null}
      tone="danger"
      loading={busy}
      onConfirm={onConfirm}
      onClose={cancel}
    />
  );
}

interface CalendarLinkProps extends Link {
  /** It came in place of the button that was pressed, which had the focus. */
  takesFocus?: boolean;
}

function useCalendarFocus({ changes, confirm }: CalendarLinkState, takesFocus: boolean) {
  const next = useRef<HTMLButtonElement>(null);
  const question = useRef<Element | null>(null);
  useEffect(() => {
    // A closing confirmation can still hold focus while the replacement appears.
    const active = document.activeElement;
    if (changes > 0 && (active === document.body || question.current?.contains(active))) {
      next.current?.focus();
    }
    question.current = null;
  }, [changes]);
  useEffect(() => {
    if (takesFocus && document.activeElement === document.body) {
      next.current?.focus();
    }
  }, [takesFocus]);
  const onConfirm = (): void => {
    question.current = document.activeElement?.closest('[role="alertdialog"]') ?? null;
    void confirm();
  };
  return { next, onConfirm };
}

/** The person's due dates as an address for their own calendar app. */
export function CalendarLink({ since, takesFocus = false }: CalendarLinkProps): JSX.Element {
  const { myLms: card } = useLook();
  const link = useCalendarLink(since);
  const { next, onConfirm } = useCalendarFocus(link, takesFocus);
  const { url } = link;
  return (
    <section className={card.panel} aria-label={COPY.title}>
      <div className={card.head}>
        <h2>{COPY.title}</h2>
      </div>
      {url === null ? null : <FreshLink key={url} url={url} next={next} tell={link.tell} />}
      <About since={link.since} url={url} />
      <Actions link={link} next={next} />
      <Said said={link.said} problem={link.problem} />
      <Question link={link} onConfirm={onConfirm} />
    </section>
  );
}
