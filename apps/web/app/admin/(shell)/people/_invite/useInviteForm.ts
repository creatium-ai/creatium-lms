import { useRouter } from 'next/navigation';
import { useMemo, useRef, useState, type FormEvent, type RefObject } from 'react';
import { invitePeopleAction } from '../_actions/invite-actions';
import { INVITE_FIELDS, type InviteField } from '../_actions/invite-fields';
import type { SendResult, SentInvites } from '../_actions/invites';
import * as C from '../_copy/invites';
import { EMAIL_LIMIT, parseEmails, type ParsedEmails } from './parse-emails';
import { useAfterPress } from './useAfterPress';

/** The choice for "no role": every person can learn without one. */
export const LEARNER_VALUE = 'learner';

export interface Team {
  id: string;
  name: string;
}

type Errors = Partial<Record<InviteField, string>>;
interface FormState {
  errors: Errors;
  /** A problem that is not about one field. */
  problem: string | null;
}
const CLEAN: FormState = { errors: {}, problem: null };

/** What was said about the addresses was about those before the typing went on. */
const withoutEmailsError = ({ errors, problem }: FormState): FormState => ({
  errors: { ...errors, emails: undefined },
  problem,
});

type NotSent = Exclude<SendResult, { kind: 'sent' }>;

/** What is wrong with the addresses before anything is sent; null when they can go. */
export function emailsProblem(parsed: ParsedEmails): string | null {
  if (parsed.valid.length === 0) {
    return parsed.invalid.length > 0 ? C.NONE_VALID : C.NO_EMAILS;
  }
  const typed = parsed.valid.length + parsed.invalid.length;
  return parsed.tooMany ? C.tooManyCopy(typed - EMAIL_LIMIT) : null;
}

function stateOf(result: NotSent): FormState {
  if (result.kind === 'company_limit') {
    return { ...CLEAN, problem: result.message };
  }
  if (result.kind === 'invalid') {
    const wrong = INVITE_FIELDS.filter((field) => result.fields.includes(field));
    return { ...CLEAN, errors: Object.fromEntries(wrong.map((f) => [f, C.FIELD_COPY[f]])) };
  }
  if (result.reason === 'team_gone') {
    return { ...CLEAN, errors: { unitId: C.SEND_REFUSED.team_gone } };
  }
  return { ...CLEAN, problem: C.withReference(C.SEND_REFUSED[result.reason], result.requestId) };
}

async function send(input: unknown): Promise<SendResult> {
  try {
    return await invitePeopleAction(input);
  } catch {
    return { kind: 'refused', reason: 'unreachable', requestId: null };
  }
}

// The entries that are not addresses go too, so each gets its own line in the results.
const bodyOf = (parsed: ParsedEmails, role: string, team: Team | null) => ({
  emails: [...parsed.valid, ...parsed.invalid],
  role: role === LEARNER_VALUE ? null : role,
  unitId: team?.id ?? null,
});

/** The addresses and what is wrong with them, which is said once the field was left and until typing goes on. */
function useEmails(onType: () => void) {
  const afterPress = useAfterPress();
  const [text, setText] = useState('');
  const [wasLeft, setWasLeft] = useState(false);
  const parsed = useMemo(() => parseEmails(text), [text]);
  const isChecked = wasLeft && text.trim() !== '';
  return {
    text,
    parsed,
    type: (typed: string): void => {
      setText(typed);
      setWasLeft(false);
      onType();
    },
    leave: (): void => afterPress(() => setWasLeft(true)),
    problem: isChecked ? emailsProblem(parsed) : null,
    wrong: isChecked ? parsed.invalid : [],
  };
}

export interface InviteFormOptions {
  field: RefObject<HTMLTextAreaElement | null>;
  onSent: (sent: SentInvites) => void;
}

/** What is typed and picked for an invite, and the one send it makes. */
export function useInviteForm({ field, onSent }: InviteFormOptions) {
  const router = useRouter();
  const busy = useRef(false);
  const [role, setRole] = useState(LEARNER_VALUE);
  const [team, setTeam] = useState<Team | null>(null);
  const [sending, setSending] = useState(false);
  const [state, setState] = useState<FormState>(CLEAN);
  const emails = useEmails(() => setState(withoutEmailsError));
  const { parsed } = emails;
  const invite = async (): Promise<void> => {
    busy.current = true;
    setSending(true);
    setState(CLEAN);
    const result = await send(bodyOf(parsed, role, team));
    busy.current = false;
    setSending(false);
    if (result.kind === 'sent') {
      onSent(result);
      return;
    }
    setState(stateOf(result));
    if (result.kind === 'refused' && result.reason === 'signed_out') {
      router.refresh();
    }
  };
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    const problem = emailsProblem(parsed);
    if (problem !== null) {
      setState({ ...CLEAN, errors: { emails: problem } });
      field.current?.focus();
    } else if (!busy.current) {
      // A second Enter or click lands before the first render that shows the button as busy.
      void invite();
    }
  };
  return { emails, role, setRole, team, setTeam, sending, state, submit };
}

export type InviteForm = ReturnType<typeof useInviteForm>;
