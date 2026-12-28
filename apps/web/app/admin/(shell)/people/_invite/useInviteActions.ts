'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useRef, useState } from 'react';
import * as C from '../_copy/invites';
import { askCancel } from './cancel-outcome';
import type { NotMailed } from './invited-when';
import { askResend } from './resend-outcome';

/** A person who holds an invite, as far as these actions need to know them. */
export interface Invitee {
  id: string;
  name: string | null;
  email: string;
  /** They hold an invite, so sending is sending again: the link they had stops working. */
  invited: boolean;
}

/** How the last action ended, in a sentence. */
export interface InviteSaid {
  tone: 'done' | 'problem';
  text: string;
  /** The control that asked is about to go, so the focus comes to what was said. */
  takesFocus: boolean;
}

/** A new link to pass on by hand, because no mail went out. */
export interface NewLink {
  email: string;
  link: string;
  because: NotMailed;
  /** The first link this person was given. */
  first: boolean;
}

interface Asked {
  /** Kept while the dialog closes, so its words do not change. */
  person: Invitee | null;
  open: boolean;
}

/** One request at a time: a second click lands before the first render that shows it as busy. */
function useOneAtATime(onStart: () => void) {
  const busy = useRef(false);
  const [pending, setPending] = useState<string | null>(null);
  const run = async <T>(id: string, ask: (id: string) => Promise<T>): Promise<T | null> => {
    if (busy.current) {
      return null;
    }
    busy.current = true;
    setPending(id);
    onStart();
    const outcome = await ask(id);
    busy.current = false;
    setPending(null);
    return outcome;
  };
  return { busy, pending, run };
}

function useSaid() {
  const router = useRouter();
  const [said, setSaid] = useState<InviteSaid | null>(null);
  const refuse = (outcome: { text: string; reload: boolean }): void => {
    setSaid({ tone: 'problem', text: outcome.text, takesFocus: false });
    if (outcome.reload) {
      router.refresh();
    }
  };
  const done = (text: string, takesFocus = false): void =>
    setSaid({ tone: 'done', text, takesFocus });
  const forget = useCallback((): void => setSaid(null), []);
  return { said, refuse, done, forget };
}

type Run = ReturnType<typeof useOneAtATime>['run'];
type Say = Pick<ReturnType<typeof useSaid>, 'done' | 'refuse'>;

function useResend(run: Run, { done, refuse }: Say) {
  const [link, setLink] = useState<NewLink | null>(null);
  const [unsure, setUnsure] = useState(false);
  /** Sends an invite: the first one, or a new one in place of the one they hold. */
  const resend = async (person: Invitee): Promise<void> => {
    const outcome = await run(person.id, askResend);
    setUnsure(outcome !== null && outcome.kind !== 'sent' && outcome.because === 'unsure');
    if (outcome?.kind === 'sent') {
      done(person.invited ? C.resentCopy(person.email) : C.firstSentCopy(person.email));
    } else if (outcome?.kind === 'link') {
      const { link: made, because } = outcome;
      setLink({ email: person.email, link: made, because, first: !person.invited });
    } else if (outcome) {
      refuse(outcome);
    }
  };
  return {
    link,
    /** The last one sent from here got no answer from the mail server. */
    unsure,
    resend,
    closeLink: () => setLink(null),
  };
}

/** Sends an invite again or cancels it, one at a time, and keeps how it ended. */
export function useInviteActions() {
  const { said, refuse, done, forget } = useSaid();
  const { busy, pending, run } = useOneAtATime(forget);
  const sending = useResend(run, { done, refuse });
  const [asked, setAsked] = useState<Asked>({ person: null, open: false });
  const close = (): void => setAsked((current) => ({ ...current, open: false }));
  const cancel = async (): Promise<void> => {
    const { person } = asked;
    const outcome = person ? await run(person.id, askCancel) : null;
    close();
    if (person && outcome?.kind === 'cancelled') {
      // No invite, no menu and no card for it: what asked for this goes with the next read.
      done(C.cancelledCopy(person.email), true);
    } else if (outcome?.kind === 'said') {
      refuse(outcome);
    }
  };
  return {
    ...sending,
    pending,
    said,
    /** Clears what was said, once something else has changed the person. */
    forget,
    asked,
    cancel,
    askCancel: (person: Invitee) => setAsked({ person, open: !busy.current }),
    keep: close,
  };
}

export type InviteActions = ReturnType<typeof useInviteActions>;
