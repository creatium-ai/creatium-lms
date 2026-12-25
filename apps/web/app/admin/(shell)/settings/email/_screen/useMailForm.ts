'use client';

import { MailSettingsBody, type MailSettings } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import { bodyOf, canReuse, OTHER, providerOf, PROVIDERS, valuesOf } from './account';
import { mailAction } from './actions';
import type { MailAction, MailAnswer, MailFailure, MailField } from './change';
import { lost } from './lost';

type Doing = MailAction['do'];

function useAccount(initial: MailSettings, company: string, clear: () => void) {
  const [settings, setSettings] = useState(initial);
  const [provider, setProvider] = useState(() => providerOf(initial.settings));
  const [values, setValues] = useState(() => valuesOf(initial.settings, undefined, company));
  const show = (next: MailSettings, picked = providerOf(next.settings)): void => {
    setSettings(next);
    setProvider(picked);
    setValues(valuesOf(next.settings, picked, company));
  };
  const type = (field: MailField, value: string) => {
    clear();
    const follows =
      provider !== OTHER && field === 'username' && values.fromAddress === values.username;
    setValues({ ...values, ...(follows && { fromAddress: value }), [field]: value });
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
  return {
    settings,
    provider,
    values,
    show,
    type,
    pick,
    reuse: canReuse(settings.settings, values),
  };
}

function withoutUser(password: string, saved?: boolean): MailFailure | null {
  if (password) {
    return { kind: 'invalid', fields: ['username'] };
  }
  return saved ? { kind: 'remove_first' } : null;
}

function loginProblem(account: ReturnType<typeof useAccount>): MailFailure | null {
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
  const [answer, setAnswer] = useState<MailAnswer | null>(null);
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
    const body = bodyOf(account.settings.settings, account.values);
    const input: MailAction = what === 'remove' ? { do: what } : { do: what, body };
    busy.current = true;
    setDoing(what);
    setAnswer(null);
    const said = await mailAction(input).catch(() => lost(what));
    busy.current = false;
    setDoing(null);
    setAnswer(said);
    if (said.kind === 'saved') {
      account.show(said.settings);
    } else if (said.kind === 'server') {
      account.show({ source: 'server' });
    }
    return said;
  };
  return { ...account, doing, answer, run };
}
export type MailForm = ReturnType<typeof useMailForm>;
