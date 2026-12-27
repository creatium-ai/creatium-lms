'use client';

import type { CourseEmails, MailSettings, Reminders } from '@open-lms/contracts';
import { Button, ConfirmDialog, Notice, RadioGroup, SectionCard } from '@open-lms/maker-ui';
import { useState, type FormEvent, type JSX } from 'react';
import { SettingsPageTop, SettingsStack } from '../../../../_ui/settings';
import { Actions, Form, ProviderCards, Said } from '../../_shared/provider-styles';
import { CourseEmailsCard } from '../_course-emails/CourseEmailsCard';
import { RemindersCard } from '../_reminders/RemindersCard';
import { PROVIDERS } from './account';
import * as C from './copy';
import { LoginFields, SenderFields } from './MailFields';
import type { MailForm } from './useMailForm';
import { usePageMailForm } from './usePageMailForm';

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

/** What stops email until somebody acts, before anyone fills in the form. */
function Problem({ settings }: { settings: MailSettings }): JSX.Element | null {
  const lost = settings.settings?.passwordLost ? C.PASSWORD_LOST : null;
  const said = settings.needsKey ? C.NEEDS_KEY : lost;
  return said === null ? null : <Notice tone="warning">{said}</Notice>;
}

function Edit({ initial }: { initial: MailSettings }): JSX.Element {
  const form = usePageMailForm(initial);
  const { source, needsKey } = form.settings;
  if (source === 'server' || (source === 'none' && needsKey)) {
    return <Unavailable settings={form.settings} />;
  }
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void form.run('save');
  };
  return (
    <>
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
    </>
  );
}

/** Nothing can be changed here, and why. */
function Unavailable({ settings }: { settings: MailSettings | null }): JSX.Element {
  const byServer = settings?.source === 'server';
  const problem = settings?.needsKey ? C.NEEDS_KEY : C.UNREADABLE;
  return <Notice tone={byServer ? 'info' : 'warning'}>{byServer ? C.SERVER : problem}</Notice>;
}

interface EmailScreenProps {
  /** Null when they could not be read, and "elsewhere" on an install that shares its mail server. */
  settings: MailSettings | null | 'elsewhere';
  courseEmails: CourseEmails | null;
  reminders: Reminders | null;
}

/** Server configuration takes precedence. Only the API can decide if this page may make changes. */
function MailServer({ settings }: Pick<EmailScreenProps, 'settings'>): JSX.Element | null {
  if (settings === 'elsewhere') {
    return null;
  }
  return settings ? <Edit initial={settings} /> : <Unavailable settings={null} />;
}

export const EmailScreen = (props: EmailScreenProps): JSX.Element => (
  <SettingsStack>
    <SettingsPageTop entry={{ key: 'email', label: 'Email' }} />
    <MailServer settings={props.settings} />
    <CourseEmailsCard current={props.courseEmails} />
    <RemindersCard current={props.reminders} />
  </SettingsStack>
);
