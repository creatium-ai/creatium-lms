import { useRef, useState, type RefObject } from 'react';
import { parseEmails } from '../(shell)/people/_invite/parse-emails';
import { PEOPLE as C } from './copy';

export interface TypedEmail {
  text: string;
  /** Whether it is an address. */
  ok: boolean;
}

export interface EmailList {
  field: RefObject<HTMLTextAreaElement | null>;
  emails: readonly TypedEmail[];
  /** What is typed and is no chip yet. */
  draft: string;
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
export function useEmails(onChange: () => void): EmailList {
  const field = useRef<HTMLTextAreaElement>(null);
  const [emails, setEmails] = useState<readonly TypedEmail[]>([]);
  const [draft, setDraft] = useState('');
  const [said, setSaid] = useState('');
  const focus = () => field.current?.focus();
  return {
    field,
    emails,
    draft,
    said,
    type: setDraft,
    take: (text) => {
      const next = added(emails, text);
      setDraft('');
      setEmails(next);
      if (next !== emails) {
        onChange();
        const wrong = next.slice(emails.length).find((one) => !one.ok);
        setSaid(wrong ? C.bad(wrong.text) : C.added(next.length - emails.length));
      }
      return next;
    },
    remove: (index) => {
      onChange();
      setEmails(emails.filter((_, at) => at !== index));
      // The button that was pressed is gone.
      focus();
    },
    focus,
  };
}
