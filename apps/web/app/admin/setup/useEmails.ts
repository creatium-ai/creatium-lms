import { useRef, useState, type RefObject } from 'react';
import { parseEmails } from '../(shell)/people/_invite/parse-emails';
import { PEOPLE as C } from './copy';
import type { TypedEmail, TypedEmails, useTypedEmails } from './useTypedEmails';

export interface EmailList extends TypedEmails {
  field: RefObject<HTMLTextAreaElement | null>;
  /** For a screen reader: what just became a chip. */
  said: string;
  type: (text: string) => void;
  /** Turns text into chips and answers the whole list, as state is only there a render later. */
  take: (text: string) => readonly TypedEmail[];
  remove: (index: number) => void;
  focus: () => void;
}

/** New addresses after the ones there are, in the order typed, and none of them twice. */
function added(emails: readonly TypedEmail[], text: string): readonly TypedEmail[] {
  const { valid, invalid } = parseEmails(text);
  const fresh = [
    ...valid.map((one) => ({ text: one, ok: true })),
    ...invalid.map((one) => ({ text: one, ok: false })),
  ].filter((one) => !emails.some((there) => there.text === one.text));
  return fresh.length === 0 ? emails : [...emails, ...fresh];
}

/** `onChange` runs when an address was added or removed, so an old complaint can go. */
export function useEmails(
  typed: ReturnType<typeof useTypedEmails>,
  onChange: () => void,
): EmailList {
  const field = useRef<HTMLTextAreaElement>(null);
  const { emails, draft, change } = typed;
  const [said, setSaid] = useState('');
  const focus = () => field.current?.focus();
  return {
    field,
    emails,
    draft,
    said,
    type: (text) => change({ draft: text }),
    take: (text) => {
      const next = added(emails, text);
      change({ emails: next, draft: '' });
      if (next !== emails) {
        onChange();
        const wrong = next.slice(emails.length).find((one) => !one.ok);
        setSaid(wrong ? C.bad(wrong.text) : C.added(next.length - emails.length));
      }
      return next;
    },
    remove: (index) => {
      onChange();
      change({ emails: emails.filter((_, at) => at !== index) });
      // The button that was pressed is gone.
      focus();
    },
    focus,
  };
}
