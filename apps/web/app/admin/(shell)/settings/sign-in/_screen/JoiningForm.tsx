'use client';

import type { CompanyRegistration } from '@open-lms/contracts';
import { Button, Notice, Switch, TextField } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { BLOCKED, FORM } from '../_copy/joining';
import * as S from './styles';
import type { Changes } from './useChanges';
import { useJoiningForm } from './useJoiningForm';

export interface JoiningFormProps {
  settings: CompanyRegistration;
  changes: Changes;
}

const Domains = ({ form }: { form: ReturnType<typeof useJoiningForm> }): JSX.Element => (
  <TextField
    label={FORM.domains}
    placeholder={FORM.placeholder}
    hint={FORM.hint}
    autoCapitalize="none"
    spellCheck={false}
    value={form.typed}
    onChange={(event) => form.set({ typed: event.target.value })}
    error={form.error ? <span role="alert">{form.error}</span> : undefined}
  />
);

/** Whether people may join, with which addresses, and whether an admin decides. */
export function JoiningForm({ settings, changes }: JoiningFormProps): JSX.Element {
  const form = useJoiningForm(settings, changes);
  const { blocked } = settings;
  return (
    <S.Form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.save();
      }}
    >
      {blocked ? <Notice tone="neutral">{BLOCKED[blocked]}</Notice> : null}
      <Switch
        label={FORM.on}
        checked={form.enabled}
        // One that is on can always be turned off.
        disabled={blocked !== null && !form.enabled}
        onChange={(enabled) => form.set({ enabled })}
      />
      <Domains form={form} />
      <Switch
        label={FORM.approval}
        description={form.approvalKept ? FORM.approvalKept : undefined}
        checked={form.needsApproval}
        disabled={form.approvalKept}
        onChange={(needsApproval) => form.set({ needsApproval })}
      />
      <S.Under>
        <Button type="submit" loading={changes.pending} busyLabel={FORM.saving}>
          {FORM.save}
        </Button>
      </S.Under>
    </S.Form>
  );
}
