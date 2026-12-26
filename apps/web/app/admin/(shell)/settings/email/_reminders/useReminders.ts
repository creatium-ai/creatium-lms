import type { Reminders, ReminderSettings, RemindersBody } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import { failureText } from '../_course-emails/copy';
import { changeRemindersAction } from './actions';
import type { RemindersResult } from './change';
import { CHANGED } from './copy';

const settingsOf = (now: Reminders): ReminderSettings => ({
  enabled: now.enabled,
  managers: now.managers,
  daysBefore: now.daysBefore,
  daysAfter: now.daysAfter,
});

// A call that never left throws; the person needs the same words as for no answer.
const send = (body: RemindersBody): Promise<RemindersResult> =>
  changeRemindersAction(body).catch((): RemindersResult => ({ kind: 'unreachable' }));

/**
 * Each change saves at once, and shows what was asked for. What is changed while one is on its way
 * is sent after it, so that several days can be ticked in a row. Each says what it was before, so a
 * page that was opened earlier undoes nothing a colleague changed.
 */
export function useReminders(saved: Reminders) {
  const [shown, setShown] = useState(settingsOf(saved));
  const [failure, setFailure] = useState<string | null>(null);
  const stored = useRef(shown);
  const waiting = useRef<ReminderSettings | null>(null);
  const sending = useRef(false);

  const sendAll = async (): Promise<void> => {
    while (waiting.current) {
      const wanted = waiting.current;
      waiting.current = null;
      const result = await send({ ...wanted, was: stored.current });
      if (result.kind === 'done' || result.kind === 'changed') {
        stored.current = settingsOf(result.emails);
      }
      if (result.kind !== 'done') {
        waiting.current = null;
        setFailure(result.kind === 'changed' ? CHANGED : failureText(result));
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
  return { shown, failure, change };
}
