'use client';

import { MailSettingsBody, type MailSettings } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import { useLostSaves } from '../../../../_form/useLostSaves';
import {
  bodyOf,
  canReuse,
  draftOf,
  OTHER,
  PROVIDERS,
  seenOf,
  type MailDraft,
  type Values,
} from './account';
import { mailAction } from './actions';
import type { MailAction, MailAnswer, MailFailure, MailField } from './change';
import { MEANWHILE, type MailNews } from './copy';
import { lost } from './lost';
import { withTheirs } from './meanwhile';

type Doing = MailAction['do'];

function useAccount(initial: MailSettings, company: string, clear: () => void) {
  const [draft, setDraft] = useState(() => draftOf(initial, company));
  const { settings, provider, values } = draft;
  const { lost, lose, forget } = useLostSaves<Values>();
  const show = (next: MailSettings, picked?: MailDraft['provider']) =>
    setDraft(draftOf(next, company, picked));
  /** The form goes on from what is known to be there now. */
  const settle = (next: MailSettings) => {
    forget();
    show(next);
  };
  /** Someone else saved first. The form goes on from there, and answers what to say about it. */
  const meet = (now: MailSettings | null, what: Doing): string => {
    if (!now) {
      return `${MEANWHILE.lead('changed', what)} ${MEANWHILE.notRead}`;
    }
    const { message, ...kept } = withTheirs(draft, now, what, company, lost);
    forget();
    setDraft(kept);
    return message;
  };
  const type = (field: MailField, value: string) => {
    clear();
    const follows =
      provider !== OTHER && field === 'username' && values.fromAddress === values.username;
    const typed = { ...values, ...(follows && { fromAddress: value }), [field]: value };
    setDraft({ ...draft, values: typed });
  };
  const pick = (id: string) => {
    if (id !== provider.value) {
      clear();
      show(
        settings,
        PROVIDERS.find(({ value }) => value === id),
      );
    }
  };
  /** No answer came. The password is not kept: what is stored never tells it. */
  const doubt = () => lose({ ...values, password: '' });
  const reuse = canReuse(settings.settings, values);
  return { ...draft, settle, doubt, meet, type, pick, reuse };
}

type Account = ReturnType<typeof useAccount>;

/** Brings the form to what the answer says is there now. */
function hear(account: Account, said: MailAnswer, what: Doing): MailNews {
  if (said.kind === 'changed_meanwhile') {
    return { kind: 'meanwhile', message: account.meet(said.now, what) };
  }
  if (said.kind === 'saved') {
    account.settle(said.settings);
  } else if (said.kind === 'server') {
    account.settle({ source: 'server' });
  } else if (said.kind === 'unreachable' && what === 'save') {
    account.doubt();
  }
  return said;
}

function inputOf({ settings, values }: Account, what: Doing): MailAction {
  const seen = seenOf(settings);
  return what === 'remove'
    ? { do: what, ...seen }
    : { do: what, body: bodyOf(settings.settings, values), ...seen };
}

function withoutUser(password: string, saved?: boolean): MailFailure | null {
  if (password) {
    return { kind: 'invalid', fields: ['username'] };
  }
  return saved ? { kind: 'remove_first' } : null;
}

function loginProblem(account: Account): MailFailure | null {
  const { values, settings, provider, reuse } = account;
  if (provider === OTHER && !values.username.trim()) {
    return withoutUser(values.password, settings.settings?.hasPassword);
  }
  const fields: MailField[] = [];
  if (
    provider !== OTHER &&
    !MailSettingsBody.shape.fromAddress.safeParse(values.username).success
  ) {
    fields.push('username');
  }
  if (!reuse && !values.password) {
    fields.push('password');
  }
  return fields.length ? { kind: 'invalid', fields } : null;
}

/** Only one request can be in flight. Saving clears the password, testing keeps the draft. */
export function useMailForm(initial: MailSettings, company = '') {
  const busy = useRef(false);
  const [doing, setDoing] = useState<Doing | null>(null);
  const [answer, setAnswer] = useState<MailNews | null>(null);
  const account = useAccount(initial, company, () => setAnswer(null));
  const run = async (what: Doing): Promise<MailAnswer | null> => {
    if (busy.current) {
      return null;
    }
    const problem = what === 'remove' ? null : loginProblem(account);
    if (problem) {
      setAnswer(problem);
      return problem;
    }
    busy.current = true;
    setDoing(what);
    setAnswer(null);
    const said = await mailAction(inputOf(account, what)).catch(() => lost(what));
    busy.current = false;
    setDoing(null);
    setAnswer(hear(account, said, what));
    return said;
  };
  return { ...account, doing, answer, run };
}
export type MailForm = ReturnType<typeof useMailForm>;
