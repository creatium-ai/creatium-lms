'use client';

import type { MeetingServerSettings } from '@open-lms/contracts';
import { Button, ConfirmDialog, Notice, SectionCard } from '@open-lms/maker-ui';
import { useState, type FormEvent, type JSX } from 'react';
import { LocalDate } from '../../../../(learner)/_courses/LocalDate';
import { SettingsPageTop, SettingsStack } from '../../../_ui/settings';
import { Actions, Form, Row, Said, SavedKey } from '../_shared/provider-styles';
import type { MeetingsAnswer } from './change';
import * as C from './copy';
import { Fields } from './Fields';
import { useMeetingsForm, type MeetingsForm } from './useMeetingsForm';

const wentWell = (answer: MeetingsAnswer): boolean =>
  answer.kind === 'saved' || (answer.kind === 'checked' && answer.result === 'ok');

function textOf(answer: MeetingsAnswer): string {
  if (answer.kind === 'saved') {
    return answer.settings.server ? 'Saved.' : 'Removed.';
  }
  if (answer.kind === 'invalid') {
    return C.INVALID;
  }
  return answer.kind === 'checked' ? C.CHECKED[answer.result] : C.FAILURES[answer.kind];
}

function Saved({ form, onRemove }: { form: MeetingsForm; onRemove: () => void }) {
  const { settings, doing, secretOpen, replace } = form;
  const { server, status } = settings;
  if (!server) {
    return null;
  }
  return (
    <Row>
      <SavedKey>
        <strong>{server.address}</strong>
        {server.unreadable ? (
          <span>{C.LOST_SECRET}</span>
        ) : (
          <span>
            Changed <LocalDate iso={server.changedAt} /> by{' '}
            {server.changedBy ?? 'someone no longer listed'}
          </span>
        )}
      </SavedKey>
      <Row>
        {status !== 'ready' || secretOpen ? null : (
          <Button variant="secondary" onClick={replace}>
            Replace secret
          </Button>
        )}
        <Button variant="tertiary" disabled={doing !== null} onClick={onRemove}>
          Remove server
        </Button>
      </Row>
    </Row>
  );
}

function Buttons({ form: { doing, run, secretOpen } }: { form: MeetingsForm }): JSX.Element {
  const waiting = (what: typeof doing) => ({
    loading: doing === what,
    disabled: doing !== null && doing !== what,
  });
  return (
    <>
      <Button variant="secondary" {...waiting('check')} onClick={() => void run('check')}>
        Check connection
      </Button>
      {secretOpen ? (
        <Button type="submit" {...waiting('save')}>
          Save
        </Button>
      ) : null}
    </>
  );
}

const AskToRemove = ({ form, onClose }: { form: MeetingsForm; onClose: () => void }) => (
  <ConfirmDialog
    open
    tone="danger"
    {...C.REMOVE}
    confirmLabel="Remove server"
    loading={form.doing === 'remove'}
    onClose={onClose}
    onConfirm={() => void form.run('remove').then(onClose)}
  />
);

function ServerCard({ form }: { form: MeetingsForm }): JSX.Element {
  const [removing, setRemoving] = useState(false);
  const { answer, doing, run, settings } = form;
  const ready = settings.status === 'ready';
  const well = answer !== null && wentWell(answer);
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    void run('save');
  };
  return (
    <SectionCard title={C.CARD_TITLE} description={C.ABOUT}>
      <Form onSubmit={submit} noValidate>
        <Saved form={form} onRemove={() => setRemoving(true)} />
        {ready ? <Fields form={form} /> : null}
        {answer && !well ? (
          <Notice tone="warning" role="alert">
            {textOf(answer)}
          </Notice>
        ) : null}
        <Actions>
          <Said role="status">
            {doing === 'check' ? 'Checking.' : null}
            {well ? textOf(answer) : null}
          </Said>
          {ready ? <Buttons form={form} /> : null}
        </Actions>
      </Form>
      {removing ? <AskToRemove form={form} onClose={() => setRemoving(false)} /> : null}
    </SectionCard>
  );
}

function Loaded({ initial }: { initial: MeetingServerSettings }): JSX.Element {
  const form = useMeetingsForm(initial);
  const { status, server } = form.settings;
  const ready = status === 'ready';
  return (
    <>
      {ready ? null : <Notice tone="warning">{C.NOT_READY[status]}</Notice>}
      {ready || server ? <ServerCard form={form} /> : null}
    </>
  );
}

/** The company's meeting server. `view` is null when the settings could not be read. */
export function MeetingsScreen({ view }: { view: MeetingServerSettings | null }): JSX.Element {
  return (
    <SettingsStack>
      <SettingsPageTop entry={{ key: 'meetings', label: C.TITLE }} fact={C.FACT} />
      {view ? <Loaded initial={view} /> : <Notice tone="warning">{C.UNREADABLE}</Notice>}
    </SettingsStack>
  );
}
