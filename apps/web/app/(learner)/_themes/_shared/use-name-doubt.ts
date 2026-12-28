import type { MyName } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import type { ClientFailure } from '../../_client/learner-api';
import { readMyName } from '../../_client/my-settings';
import { useLaterLook } from '../../_client/use-later-look';
import { whatIsStored } from '../../_client/what-is-stored';

/** A name that was sent, and why nobody knows what became of it. */
export interface Doubt {
  sent: string;
  failure: ClientFailure;
}

export const whetherSaved = ({ sent, failure }: Doubt) =>
  whatIsStored<MyName>(failure, readMyName, (now) => now.displayName === sent);

/**
 * The last name nobody knows about, and a look at it beside the name shown, once the field is
 * left. It touches nothing that is typed or sent since.
 */
export function useNameDoubt(took: (name: string) => void) {
  const [doubt, setDoubt] = useState<Doubt | null>(null);
  const [looking, setLooking] = useState(false);
  const turns = useRef(0);
  const later = useLaterLook();
  /** What was asked for before a new name is sent no longer counts. */
  const dropAnswers = (): void => {
    turns.current += 1;
    later.drop();
  };
  /** A name that was not stored just now may be in a moment: one more look, which says nothing. */
  const lookLater = (open: Doubt, made: (name: string) => void): void => {
    const turn = turns.current;
    const see = async (): Promise<void> => {
      const end = await whetherSaved(open);
      if (end.isMade && turn === turns.current) {
        made(open.sent);
      }
    };
    later.plan(() => void see());
  };
  /** False while nobody knows. */
  const look = async (): Promise<boolean> => {
    if (doubt === null || looking) {
      return doubt === null;
    }
    const turn = turns.current;
    setLooking(true);
    const end = await whetherSaved(doubt);
    setLooking(false);
    const isKnown = end.isMade || !end.isUnsure;
    if (turn === turns.current && isKnown) {
      setDoubt(null);
      if (end.isMade) {
        took(doubt.sent);
      } else {
        lookLater(doubt, took);
      }
    }
    return isKnown;
  };
  return { doubt, setDoubt, looking, dropAnswers, look, lookLater };
}
