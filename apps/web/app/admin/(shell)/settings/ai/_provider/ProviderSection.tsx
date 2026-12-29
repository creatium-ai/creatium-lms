'use client';

import { AiProviderId, type AiProviderSettings, type AiProviderState } from '@open-lms/contracts';
import { Button, ConfirmDialog, Notice, RadioGroup, SectionCard } from '@open-lms/maker-ui';
import { useState, type FormEvent, type JSX } from 'react';
import type { AiProviderAnswer } from './change';
import * as C from './copy';
import { ProviderFields, SavedKeyRow } from './ProviderFields';
import { ProviderLogo } from './ProviderLogo';
import { Actions as ActionRow, Form, Named, ProviderCards, Said, Stack } from './styles';
import { useProviderForm, type ProviderForm } from './useProviderForm';

/** Null when the settings could not be read. */
export type AiProviderView = AiProviderSettings | null;

const wentWell = (answer: AiProviderAnswer): boolean =>
  answer.kind === 'saved' || (answer.kind === 'checked' && answer.result === 'ok');

function textOf(answer: AiProviderAnswer, hasKey: boolean): string {
  if (answer.kind === 'checked') {
    return C.CHECKED[answer.result];
  }
  if (answer.kind === 'moved') {
    return C.movedText(answer.what);
  }
  if (answer.kind !== 'saved') {
    return C.FAILURES[answer.kind];
  }
  return hasKey ? 'Saved.' : 'Removed.';
}

/** What is going on, or went well. */
function Status({ form: { answer, doing, shown } }: { form: ProviderForm }): JSX.Element {
  const said = answer && wentWell(answer) ? textOf(answer, shown.key !== null) : '';
  return <Said role="status">{doing === 'check' ? 'Checking.' : said}</Said>;
}

function Problem({ form: { answer } }: { form: ProviderForm }): JSX.Element | null {
  return answer && !wentWell(answer) ? (
    <Notice tone="warning" role="alert">
      {textOf(answer, true)}
    </Notice>
  ) : null;
}

function Actions({ form }: { form: ProviderForm }): JSX.Element {
  const { settings, shown, doing, run } = form;
  const waiting = (what: typeof doing) => ({
    loading: doing === what,
    disabled: doing !== null && doing !== what,
  });
  return (
    <ActionRow>
      <Status form={form} />
      {shown.key && settings.inUse !== shown.provider ? (
        <Button variant="secondary" {...waiting('use')} onClick={() => void run('use')}>
          Use this provider
        </Button>
      ) : null}
      <Button variant="secondary" {...waiting('check')} onClick={() => void run('check')}>
        Check key
      </Button>
      <Button type="submit" {...waiting('save')}>
        Save
      </Button>
    </ActionRow>
  );
}

function RemoveDialog({ form, onClose }: { form: ProviderForm; onClose: () => void }) {
  const { settings, shown, doing, run } = form;
  return (
    <ConfirmDialog
      open
      tone="danger"
      {...C.removeCopy(shown.provider, settings.inUse === shown.provider)}
      confirmLabel="Remove key"
      loading={doing === 'remove'}
      onClose={onClose}
      onConfirm={() => void run('remove').then(onClose)}
    />
  );
}

function Name({ provider }: Pick<AiProviderState, 'provider'>): JSX.Element {
  return (
    <Named>
      <ProviderLogo provider={provider} />
      {C.nameOf(provider)}
    </Named>
  );
}

function ProviderPicker({ form }: { form: ProviderForm }): JSX.Element {
  const { settings, shown } = form;
  return (
    <ProviderCards>
      <RadioGroup
        aria-label={C.PICK}
        value={shown.provider}
        disabled={form.doing !== null}
        options={settings.providers.map((state) => ({
          value: state.provider,
          label: <Name provider={state.provider} />,
          description: C.stateText(state, settings.inUse),
        }))}
        onChange={(value) => form.pick(AiProviderId.parse(value))}
      />
    </ProviderCards>
  );
}

/** The provider that is picked: its key, its model and what can be done with them. */
function ProviderCard({ form, locked }: { form: ProviderForm; locked: boolean }): JSX.Element {
  const [removing, setRemoving] = useState(false);
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    void form.run('save');
  };
  return (
    <SectionCard title={C.nameOf(form.shown.provider)}>
      <Form onSubmit={submit} noValidate>
        <SavedKeyRow form={form} locked={locked} onRemove={() => setRemoving(true)} />
        {locked ? <Status form={form} /> : <ProviderFields form={form} />}
        <Problem form={form} />
        {locked ? null : <Actions form={form} />}
        {removing ? <RemoveDialog form={form} onClose={() => setRemoving(false)} /> : null}
      </Form>
    </SectionCard>
  );
}

function Loaded({ initial }: { initial: AiProviderSettings }): JSX.Element {
  const form = useProviderForm(initial);
  const { status, providers } = form.settings;
  const ready = status === 'ready';
  return (
    <Stack>
      {ready ? null : <Notice tone="warning">{C.NOT_READY[status]}</Notice>}
      {ready || providers.some(({ key }) => key) ? (
        <>
          <ProviderPicker form={form} />
          <ProviderCard form={form} locked={!ready} />
        </>
      ) : null}
    </Stack>
  );
}

/** Whose AI the install uses: a provider, its key and its model. */
export function ProviderSection({ view }: { view: AiProviderView }): JSX.Element {
  return view ? (
    <Loaded initial={view} />
  ) : (
    <SectionCard title={C.CARD_TITLE}>
      <Notice tone="warning">{C.UNREADABLE_LIST}</Notice>
    </SectionCard>
  );
}
