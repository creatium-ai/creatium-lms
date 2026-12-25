import { useMemo, useState } from 'react';
import { z } from 'zod';
import { useKeptDraft } from './useKeptDraft';

export interface TypedEmail {
  text: string;
  /** Whether it is an address. */
  ok: boolean;
}

export interface TypedEmails {
  emails: readonly TypedEmail[];
  /** What is typed and is no chip yet. */
  draft: string;
}

const NONE: TypedEmails = { emails: [], draft: '' };

const Shape = z.object({
  owner: z.string(),
  emails: z.array(z.object({ text: z.string(), ok: z.boolean() })).readonly(),
  draft: z.string(),
});

/** Who is to be invited. Kept from step to step and through a reload, until the invites are sent. */
export function useTypedEmails(owner: string) {
  const [typed, setTyped] = useState(NONE);
  const isEmpty = typed.emails.length === 0 && typed.draft === '';
  const drafts = useMemo(() => (isEmpty ? [] : [typed]), [isEmpty, typed]);
  useKeptDraft({
    key: 'open-lms.setup-emails.v1',
    shape: Shape,
    owner,
    drafts,
    putBack: ({ emails, draft }) => setTyped({ emails, draft }),
  });
  const change = (part: Partial<TypedEmails>) => setTyped((before) => ({ ...before, ...part }));
  return { ...typed, change, forget: () => setTyped(NONE) };
}
