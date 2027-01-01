import { useRef, useState } from 'react';
import { useFreshAfterLeaving } from '../../../../_ui/useFreshAfterLeaving';
import type { EmailsResult } from '../email/_course-emails/change';
import { failureText } from '../email/_course-emails/copy';

type SwitchFailure = Exclude<EmailsResult<unknown>, { kind: 'done' }>;
export type SwitchResult = { kind: 'done'; isOn: boolean } | SwitchFailure;

/** What the switch is to show after a change, and what to say. `isOn` null: it cannot be told. */
export interface SwitchOutcome {
  isOn: boolean | null;
  said: string | null;
}

interface SwitchCalls {
  change: (on: boolean) => Promise<SwitchResult>;
  /** How it is saved now, for after a change whose answer was lost. Null when that is not known. */
  read: () => Promise<boolean | null>;
  /** No answer came, and it was not saved. */
  notKept: string;
  /** No answer came, and whether it is on cannot be read. */
  unknown: string;
}

/** Turns it on or off. An answer that was lost is not the same as a change that was refused. */
export async function outcomeOf(
  on: boolean,
  { change, read, notKept, unknown }: SwitchCalls,
): Promise<SwitchOutcome> {
  // A call that never left throws; it is as unknown as one that got no answer.
  const result = await change(on).catch((): SwitchResult => ({ kind: 'unreachable' }));
  if (result.kind === 'done') {
    return { isOn: result.isOn, said: null };
  }
  // Neither says that nothing was saved: a gateway's own page reads as a failure.
  if (result.kind !== 'unreachable' && result.kind !== 'failed') {
    return { isOn: !on, said: failureText(result) };
  }
  const now = await read().catch(() => null);
  if (now === null) {
    return { isOn: null, said: unknown };
  }
  if (now === on) {
    return { isOn: on, said: null };
  }
  return { isOn: now, said: result.kind === 'failed' ? failureText(result) : notKept };
}

/** The switch saves at once. While that is on its way it shows what was asked for. */
export function useSwitch(saved: boolean, turnTo: (on: boolean) => Promise<SwitchOutcome>) {
  const [isOn, setIsOn] = useState(saved);
  const [isUnknown, setIsUnknown] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  // Guard a second activation even before React renders the saving state.
  const sending = useRef(false);
  const leaveStale = useFreshAfterLeaving();

  const turn = async (on: boolean): Promise<void> => {
    if (sending.current) {
      return;
    }
    sending.current = true;
    setIsSaving(true);
    setFailure(null);
    setIsOn(on);
    const outcome = await turnTo(on);
    setIsUnknown(outcome.isOn === null);
    if (outcome.isOn === null) {
      leaveStale();
    }
    setIsOn(outcome.isOn ?? on);
    setFailure(outcome.said);
    sending.current = false;
    setIsSaving(false);
  };
  return { isOn, isUnknown, isSaving, failure, turn };
}
