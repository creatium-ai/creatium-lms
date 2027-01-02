import type { Reminders, ReminderSettings } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import { useFreshAfterLeaving } from '../../../../../_ui/useFreshAfterLeaving';
import { failureText } from '../_course-emails/copy';
import { changeRemindersAction, readRemindersAction } from './actions';
import type { RemindersResult } from './change';
import { CHANGED, UNKNOWN } from './copy';

const settingsOf = (now: Reminders): ReminderSettings => ({
  enabled: now.enabled,
  managers: now.managers,
  completions: now.completions,
  daysBefore: now.daysBefore,
  daysAfter: now.daysAfter,
});
// The API keeps the days in order, and a day ticked here comes last.
const hasSameDays = (some: readonly number[], others: readonly number[]): boolean =>
  some.length === others.length && some.every((day) => others.includes(day));
const isSame = (one: ReminderSettings, other: ReminderSettings): boolean =>
  one.enabled === other.enabled &&
  one.managers === other.managers &&
  one.completions === other.completions &&
  hasSameDays(one.daysBefore, other.daysBefore) &&
  hasSameDays(one.daysAfter, other.daysAfter);

/** What is saved after a change, and what to say. `saved` null: it cannot be told. */
interface Outcome {
  saved: ReminderSettings | null;
  said: string | null;
}

async function outcomeOf(wanted: ReminderSettings, was: ReminderSettings): Promise<Outcome> {
  // A call that never left throws; it is as unknown as one that got no answer.
  const result = await changeRemindersAction({ ...wanted, was }).catch((): RemindersResult => ({
    kind: 'unreachable',
  }));
  if (result.kind === 'done' || result.kind === 'changed') {
    return { saved: settingsOf(result.emails), said: result.kind === 'done' ? null : CHANGED };
  }
  // Neither says that nothing was saved: a gateway's own page reads as a failure.
  if (result.kind !== 'unreachable' && result.kind !== 'failed') {
    return { saved: was, said: failureText(result) };
  }
  const now = await readRemindersAction().catch(() => null);
  if (now === null) {
    return { saved: null, said: UNKNOWN };
  }
  const saved = settingsOf(now);
  // Not there yet: the change may still arrive, as when it waits for the look of the hour.
  return { saved, said: isSame(saved, wanted) ? null : failureText(result) };
}

/**
 * Each change saves at once, and shows what was asked for. What is changed while one is on its way
 * is sent after it, so that several days can be ticked in a row. Each says what it was before, so a
 * page that was opened earlier undoes nothing a colleague changed.
 */
export function useReminders(saved: Reminders) {
  const [shown, setShown] = useState(settingsOf(saved));
  const [isUnknown, setIsUnknown] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const stored = useRef(shown);
  const waiting = useRef<ReminderSettings | null>(null);
  const sending = useRef(false);
  const leaveStale = useFreshAfterLeaving();

  const sendAll = async (): Promise<void> => {
    while (waiting.current) {
      const wanted = waiting.current;
      waiting.current = null;
      const outcome = await outcomeOf(wanted, stored.current);
      stored.current = outcome.saved ?? stored.current;
      if (outcome.saved === null) {
        leaveStale();
      }
      if (outcome.said !== null) {
        waiting.current = null;
        setIsUnknown(outcome.saved === null);
        setFailure(outcome.said);
      }
    }
  };

  const change = async (wanted: ReminderSettings): Promise<void> => {
    setShown(wanted);
    setFailure(null);
    waiting.current = wanted;
    if (sending.current) {
      return;
    }
    sending.current = true;
    await sendAll();
    sending.current = false;
    setShown(stored.current);
  };
  return { shown, isUnknown, failure, change };
}
