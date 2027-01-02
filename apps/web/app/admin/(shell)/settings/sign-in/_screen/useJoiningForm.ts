import {
  REGISTRATION_LIMITS,
  WorkDomain,
  type CompanyRegistration,
  type CompanyRegistrationBody,
} from '@open-lms/contracts';
import { useState } from 'react';
import { saveJoiningAction } from '../_actions/actions';
import { FORM } from '../_copy/joining';
import { problemOf, type Changes } from './useChanges';

const MOST = REGISTRATION_LIMITS.domains;

interface Draft {
  enabled: boolean;
  needsApproval: boolean;
  typed: string;
  error?: string;
}

/** People type the @, and put a comma, a space or a new line between two. */
const domainsIn = (typed: string): string[] =>
  typed
    .split(/[\s,;]+/)
    .map((part) => part.replace(/^@/, ''))
    .filter((part) => part !== '');

/** What is wrong with the domains, if anything. */
function errorIn(domains: string[], enabled: boolean): string | undefined {
  if (domains.length === 0) {
    return enabled ? FORM.missing : undefined;
  }
  if (domains.length > MOST) {
    return FORM.tooMany(MOST);
  }
  return domains.every((one) => WorkDomain.safeParse(one).success) ? undefined : FORM.invalid;
}

const draftOf = ({ enabled, needsApproval, domains }: CompanyRegistration): Draft => ({
  enabled,
  needsApproval,
  typed: domains.join(', '),
});

/** What is chosen and typed. It is saved all together. */
export function useJoiningForm(settings: CompanyRegistration, changes: Changes) {
  const [draft, setDraft] = useState(() => draftOf(settings));
  const set = (part: Partial<Draft>): void =>
    setDraft((before) => ({ ...before, error: undefined, ...part }));
  const approvalKept = domainsIn(draft.typed).some(
    (domain) => domain.toLowerCase() !== settings.ownDomain,
  );
  const needsApproval = draft.needsApproval || approvalKept;
  const save = async (): Promise<void> => {
    const domains = domainsIn(draft.typed);
    const error = errorIn(domains, draft.enabled);
    if (error) {
      set({ error });
      return;
    }
    const { enabled } = draft;
    const { revision } = settings;
    const body: CompanyRegistrationBody = { enabled, needsApproval, domains, revision };
    const result = await changes.run(() => saveJoiningAction(body));
    if (result?.kind === 'saved') {
      changes.say({ tone: 'done', text: FORM.saved });
    } else if (result?.kind === 'invalid') {
      set({ error: FORM.invalid });
    } else if (result?.kind === 'refused') {
      changes.say(problemOf(result));
    }
  };
  return { ...draft, needsApproval, approvalKept, set, save };
}
