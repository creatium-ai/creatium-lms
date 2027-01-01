'use client';

import { WEBHOOK_EVENTS, WEBHOOK_LIMITS, type WebhookEvent } from '@open-lms/contracts';
import { Button, Dialog, Notice, TextField } from '@open-lms/maker-ui';
import { useEffect, useId, useRef, useState, type FormEvent, type JSX } from 'react';
import { Copyable } from '../../../../../_ui/Copyable';
import * as Parts from '../../sign-in/_screen/styles';
import { addWebhookAction } from '../_actions';
import * as C from '../_copy';
import type { AddResult } from '../_state/change';
import type { IdChoices } from '../_state/load';
import { EventBoxes } from './EventBoxes';
import { IdsChoice, type ChosenIds } from './IdsChoice';
import type { WebhookChanges } from './useWebhookChanges';

export interface AddWebhookProps {
  open: boolean;
  choices: IdChoices;
  changes: WebhookChanges;
  onClose: () => void;
}

/** The form, and the one place the new secret is kept while it is shown. */
function useAdding(changes: WebhookChanges) {
  const [url, setUrl] = useState('');
  const [events, setEvents] = useState<WebhookEvent[]>([...WEBHOOK_EVENTS]);
  const [ids, setIds] = useState<ChosenIds>({});
  const [error, setError] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setError(null);
    const result = await changes.send<AddResult>(() => addWebhookAction({ url, events, ...ids }));
    if (result?.kind === 'added') {
      setSecret(result.secret);
    } else if (result?.kind === 'invalid') {
      setError(result.message);
    }
  };
  // Not null: the dialog keeps its words while it closes.
  const forget = (): void => setSecret('');
  return { url, setUrl, events, setEvents, ids, setIds, error, secret, forget, submit };
}
type Adding = ReturnType<typeof useAdding>;

interface AddFormProps {
  form: Adding;
  formId: string;
  choices: IdChoices;
  said: WebhookChanges['said'];
}

function AddForm({ form, formId, choices, said }: AddFormProps): JSX.Element {
  const address = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (form.error !== null) {
      address.current?.focus();
    }
  }, [form.error]);
  return (
    <Parts.Form
      id={formId}
      onSubmit={(event) => void form.submit(event)}
      noValidate
      aria-label={C.ADD.title}
    >
      <TextField
        ref={address}
        type="url"
        label={C.ADD.label}
        placeholder={C.ADD.placeholder}
        hint={C.ADD.hint}
        value={form.url}
        maxLength={WEBHOOK_LIMITS.url}
        autoComplete="off"
        error={form.error ?? undefined}
        onChange={(event) => form.setUrl(event.target.value)}
      />
      <EventBoxes chosen={form.events} onChange={form.setEvents} />
      <IdsChoice choices={choices} chosen={form.ids} onChange={form.setIds} />
      {said?.tone === 'problem' ? (
        <Notice tone="warning" role="alert">
          {said.text}
        </Notice>
      ) : null}
    </Parts.Form>
  );
}

/** The secret, shown this once. The way to copy it takes the focus. */
function SecretStep({ secret }: { secret: string }): JSX.Element {
  const copy = useRef<HTMLButtonElement>(null);
  useEffect(() => copy.current?.focus(), []);
  return (
    <Parts.Stack>
      <Notice tone="warning" role="alert">
        {C.SECRET.warning} {C.SECRET.hint}
      </Notice>
      <Copyable label={C.SECRET.label} value={secret} copy={C.SECRET.copy} copyRef={copy} />
    </Parts.Stack>
  );
}

interface AskProps {
  formId: string;
  pending: boolean;
  isReady: boolean;
  onCancel: () => void;
}

function AskButtons({ formId, pending, isReady, onCancel }: AskProps): JSX.Element {
  return (
    <>
      <Button variant="tertiary" disabled={pending} onClick={onCancel}>
        {C.CANCEL}
      </Button>
      <Button
        type="submit"
        form={formId}
        disabled={!isReady}
        loading={pending}
        busyLabel={C.ADD.busy}
      >
        {C.ADD.submit}
      </Button>
    </>
  );
}

/** Adds an address, then shows its secret once. The secret is forgotten as the dialog closes. */
export function AddWebhook({ open, choices, changes, onClose }: AddWebhookProps): JSX.Element {
  const formId = useId();
  const form = useAdding(changes);
  const { secret, events } = form;
  const finish = (): void => {
    if (secret === null) {
      changes.say(null);
    } else {
      form.forget();
      changes.say({ tone: 'done', text: C.SECRET.added });
    }
    onClose();
  };
  const ask = { formId, pending: changes.pending, isReady: events.length > 0, onCancel: finish };
  return (
    <Dialog
      open={open}
      // Escape or a press beside the dialog must not lose a secret that is shown only once.
      onClose={(reason) => (secret !== null && reason !== 'close' ? undefined : finish())}
      title={secret === null ? C.ADD.title : C.SECRET.title}
      busy={changes.pending}
      actions={
        secret === null ? (
          <AskButtons {...ask} />
        ) : (
          <Button onClick={finish}>{C.SECRET.close}</Button>
        )
      }
    >
      {secret === null ? (
        <AddForm form={form} formId={formId} choices={choices} said={changes.said} />
      ) : (
        <SecretStep secret={secret} />
      )}
    </Dialog>
  );
}
