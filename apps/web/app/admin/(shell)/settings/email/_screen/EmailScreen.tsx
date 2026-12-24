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
import { PageStack } from '../../../../_ui/parts';
import { SettingsTabs } from '../../../../_ui/settings';
import { Actions, Form, ProviderCards, Said } from '../../_shared/provider-styles';
import { PROVIDERS } from './account';
import * as C from './copy';
import { LoginFields, SenderFields } from './MailFields';
import { useMailForm, type MailForm } from './useMailForm';

function FormActions({ form }: { form: MailForm }): JSX.Element {
  const { doing, answer, run } = form;
  const waiting = (what: typeof doing) => ({
    loading: doing === what,
    disabled: doing !== null && doing !== what,
  });
  const { status, problem } = C.feedback(answer);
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
      description={optional ? C.OPTIONAL : undefined}
    />
  );
}

/** What stops email until somebody acts, before anyone fills in the form. */
function Problem({ settings }: { settings: MailSettings }): JSX.Element | null {
  const lost = settings.settings?.passwordLost ? C.PASSWORD_LOST : null;
  const said = settings.needsKey ? C.NEEDS_KEY : lost;
  return said === null ? null : <Notice tone="warning">{said}</Notice>;
}

function Edit({ initial }: { initial: MailSettings }): JSX.Element {
  const form = useMailForm(initial);
  const { source, needsKey } = form.settings;
  if (source === 'server' || (source === 'none' && needsKey)) {
    return <Unavailable settings={form.settings} />;
  }
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void form.run('save');
  };
  return (
    <PageStack>
      <Header optional={source === 'none'} />
      <Problem settings={form.settings} />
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
        actions={source === 'saved' ? <Remove form={form} /> : undefined}
      >
        <Form onSubmit={submit} noValidate>
          <LoginFields form={form} />
          <SenderFields form={form} />
          <FormActions form={form} />
        </Form>
      </SectionCard>
    </PageStack>
  );
}

/** Nothing can be changed here, and why. */
function Unavailable({ settings }: { settings: MailSettings | null }): JSX.Element {
  const byServer = settings?.source === 'server';
  const problem = settings?.needsKey ? C.NEEDS_KEY : C.UNREADABLE;
  return (
    <PageStack>
      <Header />
      <Notice tone={byServer ? 'info' : 'warning'}>{byServer ? C.SERVER : problem}</Notice>
    </PageStack>
  );
}

/** Server configuration takes precedence. Only the API can decide if this page may make changes. */
export function EmailScreen({ settings }: { settings: MailSettings | null }): JSX.Element {
  return settings ? <Edit initial={settings} /> : <Unavailable settings={null} />;
}
