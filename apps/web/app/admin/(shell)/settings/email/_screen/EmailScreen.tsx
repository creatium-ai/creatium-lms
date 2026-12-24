'use client';

import type { MailSettings } from '@open-lms/contracts';
import {
  Button,
  ConfirmDialog,
  Notice,
  PageHeader,
  RadioGroup,
  SectionCard,
} from '@open-lms/maker-ui';
import { useState, type FormEvent, type JSX } from 'react';
import { Fact, PageStack } from '../../../../_ui/parts';
import { SettingsTabs } from '../../../../_ui/settings';
import { Actions, Form, ProviderCards, Said } from '../../_shared/provider-styles';
import { PROVIDERS } from './account';
import type { MailAnswer } from './change';
import * as C from './copy';
import { MailFields } from './MailFields';
import { useMailForm, type MailForm } from './useMailForm';

function feedback(answer: MailAnswer | null) {
  if (!answer) {
    return {};
  }
  if (answer.kind === 'saved') {
    return { status: answer.settings.source === 'none' ? 'Removed.' : 'Saved.' };
  }
  if (answer.kind === 'tested') {
    const message = C.TESTED[answer.result];
    return answer.result === 'ok' ? { status: message } : { problem: message };
  }
  return { problem: C.FAILURES[answer.kind] };
}

function FormActions({ form }: { form: MailForm }): JSX.Element {
  const { doing, answer, run } = form;
  const waiting = (what: typeof doing) => ({
    loading: doing === what,
    disabled: doing !== null && doing !== what,
  });
  const { status, problem } = feedback(answer);
  return (
    <>
      {problem ? (
        <Notice tone="warning" role="alert">
          {problem}
        </Notice>
      ) : null}
      <Actions>
        <Said role="status">{doing === 'test' ? 'Sending a test email.' : status}</Said>
        <Button variant="secondary" {...waiting('test')} onClick={() => void run('test')}>
          Send me a test email
        </Button>
        <Button type="submit" {...waiting('save')}>
          Save
        </Button>
      </Actions>
    </>
  );
}

function Remove({ form }: { form: MailForm }): JSX.Element {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <>
      <Button variant="tertiary" disabled={form.doing !== null} onClick={() => setOpen(true)}>
        Remove
      </Button>
      {open ? (
        <ConfirmDialog
          open
          tone="danger"
          title="Remove email settings?"
          message="Email will stop. Each invite will show a link to pass on yourself."
          confirmLabel="Remove"
          loading={form.doing === 'remove'}
          onClose={close}
          onConfirm={() => void form.run('remove').then(close)}
        />
      ) : null}
    </>
  );
}

function Header({ optional }: { optional?: boolean }): JSX.Element {
  return (
    <PageHeader
      title="Email"
      tabs={<SettingsTabs current="email" />}
      description={optional ? <Fact>{C.OPTIONAL}</Fact> : undefined}
    />
  );
}

function Edit({ initial }: { initial: MailSettings }): JSX.Element {
  const form = useMailForm(initial);
  if (form.settings.source === 'server') {
    return <Unavailable server />;
  }
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void form.run('save');
  };
  return (
    <PageStack>
      <Header optional={form.settings.source === 'none'} />
      <ProviderCards columns={3}>
        <RadioGroup
          label={C.PICK}
          value={form.provider.value}
          options={PROVIDERS}
          disabled={form.doing !== null}
          onChange={form.pick}
        />
      </ProviderCards>
      <SectionCard
        title={form.provider.label}
        description="A test goes only to your own email address. It does not save your changes."
        actions={form.settings.source === 'saved' ? <Remove form={form} /> : undefined}
      >
        <Form onSubmit={submit} noValidate>
          <MailFields form={form} />
          <FormActions form={form} />
        </Form>
      </SectionCard>
    </PageStack>
  );
}

function Unavailable({ server }: { server: boolean }): JSX.Element {
  return (
    <PageStack>
      <Header />
      <Notice tone={server ? 'info' : 'warning'}>{server ? C.SERVER : C.UNREADABLE}</Notice>
    </PageStack>
  );
}

/** Server configuration takes precedence. Only the API can decide if this page may make changes. */
export function EmailScreen({ settings }: { settings: MailSettings | null }): JSX.Element {
  return settings && settings.source !== 'server' ? (
    <Edit initial={settings} />
  ) : (
    <Unavailable server={settings?.source === 'server'} />
  );
}
