import type { Reminders, RemindersBody } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import { failureText } from '../_course-emails/copy';
import { changeRemindersAction } from './actions';
import type { RemindersResult } from './change';

const bodyOf = ({ enabled, managers, daysBefore, daysAfter }: Reminders): RemindersBody => ({
  enabled,
  managers,
  daysBefore,
  daysAfter,
});

// A call that never left throws; the person needs the same words as for no answer.
const send = (body: RemindersBody): Promise<RemindersResult> =>
  changeRemindersAction(body).catch((): RemindersResult => ({ kind: 'unreachable' }));

/**
 * Each change saves at once, and shows what was asked for. What is changed while one is on its way
 * is sent after it, so that several days can be ticked in a row.
 */
export function useReminders(saved: Reminders) {
  const [shown, setShown] = useState(bodyOf(saved));
  const [failure, setFailure] = useState<string | null>(null);
  const stored = useRef(shown);
  const waiting = useRef<RemindersBody | null>(null);
  const sending = useRef(false);

  const sendAll = async (): Promise<void> => {
    while (waiting.current) {
      const body = waiting.current;
      waiting.current = null;
      const result = await send(body);
      if (result.kind !== 'done') {
        waiting.current = null;
        setFailure(failureText(result));
        return;
      }
      stored.current = bodyOf(result.emails);
    }
  };

  const change = async (body: RemindersBody): Promise<void> => {
    setShown(body);
    setFailure(null);
    waiting.current = body;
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
