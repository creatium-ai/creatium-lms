'use client';

import { useRef, useState } from 'react';
import { askAction } from './actions';
import type { AskAnswer, AskField } from './ask';

const FAILED: AskAnswer = { kind: 'failed' };

/** The form's words and what came of sending them. What was typed stays when sending fails. */
export function useAsk(subject: string) {
  const busy = useRef(false);
  const [values, setValues] = useState({ subject, message: '' });
  const [sending, setSending] = useState(false);
  const [answer, setAnswer] = useState<AskAnswer | null>(null);
  const type = (field: AskField, value: string): void => {
    setAnswer(null);
    setValues({ ...values, [field]: value });
  };
  const send = async (): Promise<void> => {
    if (busy.current) {
      return;
    }
    const fields = (['subject', 'message'] as const).filter((field) => !values[field].trim());
    if (fields.length > 0) {
      setAnswer({ kind: 'invalid', fields });
      return;
    }
    busy.current = true;
    setSending(true);
    setAnswer(null);
    setAnswer(await askAction(values).catch(() => FAILED));
    busy.current = false;
    setSending(false);
  };
  return { values, sending, answer, type, send };
}
export type AskForm = ReturnType<typeof useAsk>;
