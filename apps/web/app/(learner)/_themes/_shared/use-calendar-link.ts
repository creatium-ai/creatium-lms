import type { CalendarLink } from '@open-lms/contracts';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { endCalendarLink, makeCalendarLink, type ClientResult } from '../../_client/learner-api';
import { CALENDAR_COPY, whyNotChanged, type Asked } from './calendar-copy';

interface Shown {
  since: string | null;
  /** The link itself, until the page is left: nobody can read it again. */
  url: string | null;
  /** What a screen reader hears after a change. */
  said: string;
  problem: string | null;
  /** Counts the changes made here. */
  changes: number;
}

export interface CalendarLinkState extends Shown {
  busy: boolean;
  /** What waits for the person's yes. */
  asked: Asked | null;
  ask: (what: Asked) => void;
  cancel: () => void;
  /** What went wrong beside a change. Null once it went well. */
  tell: (problem: string | null) => void;
  make: () => Promise<void>;
  confirm: () => Promise<void>;
}

type Changed = ClientResult<CalendarLink & { url?: string }>;

/** Runs one change at a time: the state is a render behind a double press. */
function useOneAtATime(): { busy: boolean; run: (work: () => Promise<void>) => Promise<void> } {
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const run = async (work: () => Promise<void>): Promise<void> => {
    if (running.current) {
      return;
    }
    running.current = true;
    setBusy(true);
    await work();
    setBusy(false);
    running.current = false;
  };
  return { busy, run };
}

/** The person's calendar link, and what they do with it. */
export function useCalendarLink(since: string | null): CalendarLinkState {
  const router = useRouter();
  const { busy, run } = useOneAtATime();
  const [asked, setAsked] = useState<Asked | null>(null);
  const [shown, setShown] = useState<Shown>({
    since,
    url: null,
    said: '',
    problem: null,
    changes: 0,
  });

  function took(result: Changed, said: string): void {
    setAsked(null);
    if (!result.ok) {
      setShown((now) => ({ ...now, said: '', problem: whyNotChanged(result.failure) }));
      return;
    }
    const { since: from, url = null } = result.data;
    setShown((now) => ({ since: from, url, said, problem: null, changes: now.changes + 1 }));
    // The browser keeps pages it has shown, and this one would still say what was before.
    router.refresh();
  }

  const make = (): Promise<void> =>
    run(async () => took(await makeCalendarLink(), CALENDAR_COPY.made));
  const end = (): Promise<void> =>
    run(async () => took(await endCalendarLink(), CALENDAR_COPY.ended));

  const confirm = (): Promise<void> => (asked === 'end' ? end() : make());
  const cancel = (): void => setAsked(null);
  const tell = (problem: string | null): void => setShown((now) => ({ ...now, said: '', problem }));
  return { ...shown, busy, asked, ask: setAsked, cancel, tell, make, confirm };
}
