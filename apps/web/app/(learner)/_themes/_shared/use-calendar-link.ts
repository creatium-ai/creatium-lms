import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { refreshAfterChange } from '../../../_update/old-page';
import { endCalendarLink, makeCalendarLink, readCalendarLink } from '../../_client/calendar-link';
import { isTransient, type ClientFailure } from '../../_client/learner-api';
import {
  CALENDAR_COPY as COPY,
  changedMeanwhile,
  whyNotChanged,
  type Asked,
} from './calendar-copy';
import { useSeenAgain } from './use-seen-again';

interface Shown {
  since: string | null;
  /** The link itself, until the page is left: nobody can read it again. */
  url: string | null;
  /** What a screen reader hears. */
  said: string;
  problem: string | null;
  /** Counts the changes made here. */
  changes: number;
}

const START: Omit<Shown, 'since'> = { url: null, said: '', problem: null, changes: 0 };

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

type News = Partial<Shown> & Pick<Shown, 'since'>;

const done = (since: string | null, url: string | null, said: string): News => ({
  since,
  url,
  said,
  problem: null,
});

/** What there is now, or undefined when nothing answers. */
async function sinceNow(): Promise<string | null | undefined> {
  const now = await readCalendarLink();
  return now.ok ? now.data.since : undefined;
}

/** After a refusal or no answer: the change may have been made, by this page or by another. */
async function afterFailure(failure: ClientFailure, shown: Shown): Promise<News> {
  const since = await sinceNow();
  if (since === undefined || since === shown.since) {
    return { since: shown.since, problem: whyNotChanged(failure) };
  }
  const isLost = isTransient(failure) && since !== null;
  return { since, url: null, problem: isLost ? COPY.lost : changedMeanwhile(since) };
}

async function makeOne(shown: Shown): Promise<News> {
  const result = await makeCalendarLink(shown.since);
  return result.ok
    ? done(result.data.since, result.data.url, COPY.made)
    : afterFailure(result.failure, shown);
}

async function endIt(shown: Shown): Promise<News> {
  const result = await endCalendarLink();
  if (result.ok) {
    return done(null, null, COPY.ended);
  }
  const news = await afterFailure(result.failure, shown);
  return news.since === null && shown.since !== null ? done(null, null, COPY.ended) : news;
}

/** What the page shows. `latest` has it before it is drawn, for an answer that comes in between. */
function useShown(since: string | null) {
  const [shown, setShown] = useState<Shown>({ ...START, since });
  const latest = useRef(shown);
  const show = (news: Partial<Shown>): void => {
    latest.current = { ...latest.current, ...news };
    setShown(latest.current);
  };
  return { shown, latest, show };
}

/** The person's calendar link, and what they do with it. */
export function useCalendarLink(since: string | null): CalendarLinkState {
  const router = useRouter();
  const [asked, setAsked] = useState<Asked | null>(null);
  const [busy, setBusy] = useState(false);
  const { shown, latest, show } = useShown(since);
  // Neither may wait for a render: a double press, and an answer that is older than a change.
  const running = useRef(false);
  const turns = useRef(0);

  async function change(step: (shown: Shown) => Promise<News>): Promise<void> {
    if (running.current) {
      return;
    }
    running.current = true;
    turns.current += 1;
    setBusy(true);
    const news = await step(latest.current);
    discardReturn();
    setAsked(null);
    show({ said: '', ...news, changes: latest.current.changes + 1 });
    setBusy(false);
    running.current = false;
    // The browser keeps pages it has shown, and this one would still say what was before.
    refreshAfterChange(router);
  }

  // The link may have been replaced or turned off in another window while this one stayed open.
  // An answer from around a change made here does not count: the change itself shows what there is,
  // and a new link that is taken away cannot be shown again.
  const discardReturn = useSeenAgain(async () => {
    if (running.current) {
      return;
    }
    const turn = turns.current;
    const now = await sinceNow();
    if (now === undefined || turn !== turns.current || now === latest.current.since) {
      return;
    }
    setAsked(null);
    show(done(now, null, changedMeanwhile(now)));
  });

  const make = (): Promise<void> => change(makeOne);
  const confirm = (): Promise<void> => change(asked === 'end' ? endIt : makeOne);
  const cancel = (): void => setAsked(null);
  const tell = (problem: string | null): void => show({ said: '', problem });
  return { ...shown, busy, asked, ask: setAsked, cancel, tell, make, confirm };
}
