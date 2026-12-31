'use client';

import type { CreatiumSettings } from '@open-lms/contracts';
import { Button, ConfirmDialog, Notice, SectionCard, TextField } from '@open-lms/maker-ui';
import { useState, type FormEvent, type JSX } from 'react';
import { LocalDate } from '../../../../(learner)/_courses/LocalDate';
import { SettingsPageTop, SettingsStack } from '../../../_ui/settings';
import { Actions, Form, Row, Said, SavedKey } from '../_shared/provider-styles';
import type { CreatiumAnswer } from './change';
import * as C from './copy';
import { useCreatiumForm, type CreatiumForm } from './useCreatiumForm';

const wentWell = (answer: CreatiumAnswer): boolean =>
  answer.kind === 'saved' || (answer.kind === 'checked' && answer.result === 'ok');

function textOf(answer: CreatiumAnswer, keyVisible: boolean): string {
  if (answer.kind === 'saved') {
    return answer.settings.key ? 'Saved.' : 'Removed.';
  }
  if (answer.kind === 'invalid' && !keyVisible) {
    return C.SAVED_KEY_CHECK_FAILED;
  }
  return answer.kind === 'checked' ? C.CHECKED[answer.result] : C.FAILURES[answer.kind];
}

function SavedKeyRow({ form, onRemove }: { form: CreatiumForm; onRemove: () => void }) {
  const { settings, doing, keyOpen, replace } = form;
  const { key, status } = settings;
  if (!key) {
    return null;
  }
  return (
    <Row>
      <SavedKey>
        <strong>{`Saved, ends in ${key.lastFour}`}</strong>
        {key.unreadable ? (
          <span>{C.LOST_KEY}</span>
        ) : (
          <span>
            Changed <LocalDate iso={key.changedAt} /> by{' '}
            {key.changedBy ?? 'someone no longer listed'}
          </span>
        )}
      </SavedKey>
      <Row>
        {status !== 'ready' || keyOpen ? null : (
          <Button variant="secondary" onClick={replace}>
            Replace
          </Button>
        )}
        <Button variant="tertiary" disabled={doing !== null} onClick={onRemove}>
          Remove key
        </Button>
      </Row>
    </Row>
  );
}

function KeyField({ form }: { form: CreatiumForm }): JSX.Element {
  return (
    <TextField
      type="password"
      label={form.settings.key ? 'New API key' : 'API key'}
      placeholder="Paste the key"
      hint={C.HINT}
      error={form.answer?.kind === 'invalid' ? C.KEY_ERROR : undefined}
      // Password managers skip it too: it is not this person's password.
      autoComplete="off"
      data-1p-ignore=""
      data-lpignore="true"
      spellCheck={false}
      readOnly={form.doing !== null}
      value={form.typed}
      onChange={(event) => form.type(event.target.value)}
    />
  );
}

function Buttons({
  form: { doing, keyOpen, run, settings, typed },
}: {
  form: CreatiumForm;
}): JSX.Element {
  const waiting = (what: typeof doing) => ({
    loading: doing === what,
    disabled:
      (doing !== null && doing !== what) ||
      (what === 'check' && settings.key?.unreadable && !typed.trim()),
  });
  return (
    <>
      <Button variant="secondary" {...waiting('check')} onClick={() => void run('check')}>
        Check key
      </Button>
      {keyOpen ? (
        <Button type="submit" {...waiting('save')}>
          Save
        </Button>
      ) : null}
    </>
  );
}

function KeyCard({ form }: { form: CreatiumForm }): JSX.Element {
  const [removing, setRemoving] = useState(false);
  const { answer, doing, keyOpen, run, settings } = form;
  const ready = settings.status === 'ready';
  const keyVisible = ready && keyOpen;
  const well = answer !== null && wentWell(answer);
  const said = well ? textOf(answer, keyVisible) : '';
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    void run('save');
  };
  return (
    <SectionCard title={C.CARD_TITLE} description={C.BY_CHAT}>
      <Form onSubmit={submit} noValidate>
        <SavedKeyRow form={form} onRemove={() => setRemoving(true)} />
        {keyVisible ? <KeyField form={form} /> : null}
        {answer && !well ? (
          <Notice tone="warning" role="alert">
            {textOf(answer, keyVisible)}
          </Notice>
        ) : null}
        <Actions>
          <Said role="status">{doing === 'check' ? 'Checking.' : said}</Said>
          {ready ? <Buttons form={form} /> : null}
        </Actions>
      </Form>
      {removing ? (
        <ConfirmDialog
          open
          tone="danger"
          {...C.REMOVE}
          confirmLabel="Remove key"
          loading={doing === 'remove'}
          onClose={() => setRemoving(false)}
          onConfirm={() => void run('remove').then(() => setRemoving(false))}
        />
      ) : null}
    </SectionCard>
  );
}

function Loaded({ initial }: { initial: CreatiumSettings }): JSX.Element {
  const form = useCreatiumForm(initial);
  const { status, key } = form.settings;
  const ready = status === 'ready';
  return (
    <>
      {ready ? null : <Notice tone="warning">{C.NOT_READY[status]}</Notice>}
      {ready || key ? <KeyCard form={form} /> : null}
    </>
  );
}

/** The company's Creatium key. `view` is null when the settings could not be read. */
export function CreatiumScreen({ view }: { view: CreatiumSettings | null }): JSX.Element {
  return (
    <SettingsStack>
      <SettingsPageTop entry={{ key: 'creatium', label: C.TITLE }} fact={C.FACT} />
      {view ? <Loaded initial={view} /> : <Notice tone="warning">{C.UNREADABLE}</Notice>}
    </SettingsStack>
  );
}
