'use client';

import { SUPPORT_MESSAGE_MAX, SUPPORT_SUBJECT_MAX } from '@open-lms/contracts';
import { Notice, PageHeader, TextArea, TextField } from '@open-lms/maker-ui';
import type { FormEvent, JSX } from 'react';
import { SettingsStack } from '../../../_ui/settings-styles';
import { TouchButton } from '../../../_ui/TouchButton';
import type { AskField } from './ask';
import { BackToHelp } from './BackToHelp';
import { ASK, FAILURES, FIELD_ERRORS } from './copy';
import { RequestList } from './RequestList';
import { SentView } from './SentView';
import * as S from './styles';
import { useAsk, type AskForm } from './use-ask';
import type { RequestRow } from './view';

function input({ values, sending, answer, type }: AskForm, field: AskField) {
  const invalid = answer?.kind === 'invalid' && answer.fields.includes(field);
  return {
    value: values[field],
    readOnly: sending,
    error: invalid ? FIELD_ERRORS[field] : undefined,
    onChange: (event: { target: { value: string } }) => type(field, event.target.value),
  };
}

function Problem({ answer }: Pick<AskForm, 'answer'>): JSX.Element {
  const said =
    answer && answer.kind !== 'saved' && answer.kind !== 'invalid' ? FAILURES[answer.kind] : null;
  return <div role="alert">{said ? <Notice tone="warning">{said}</Notice> : null}</div>;
}

function QuestionForm({ form, replyTo }: { form: AskForm; replyTo: string }): JSX.Element {
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    void form.send();
  };
  return (
    <S.Panel>
      <S.Form onSubmit={submit} noValidate>
        <TextField
          label="Subject"
          placeholder="What is it about?"
          maxLength={SUPPORT_SUBJECT_MAX}
          {...input(form, 'subject')}
        />
        <TextArea
          label="Message"
          placeholder="What happened, and where?"
          rows={5}
          maxLength={SUPPORT_MESSAGE_MAX}
          {...input(form, 'message')}
        />
        <Problem answer={form.answer} />
        <S.Foot>
          <S.Reply>
            Reply to <strong>{replyTo}</strong>
          </S.Reply>
          <TouchButton type="submit" loading={form.sending}>
            Send
          </TouchButton>
        </S.Foot>
      </S.Form>
    </S.Panel>
  );
}

export interface AskScreenProps {
  /** The signed-in person's own address. It is shown, and never typed. */
  replyTo: string;
  requests: readonly RequestRow[];
  /** What the question is about, when the page it came from says so. */
  subject?: string;
}

/** A question for whoever runs the LMS, then what came of sending it. */
export function AskScreen({ replyTo, requests, subject = '' }: AskScreenProps): JSX.Element {
  const form = useAsk(subject);
  const { answer } = form;
  if (answer?.kind !== 'saved') {
    return (
      <SettingsStack>
        <PageHeader breadcrumbs={<BackToHelp />} title={ASK} />
        <QuestionForm form={form} replyTo={replyTo} />
      </SettingsStack>
    );
  }
  // The page may have been read again since, with the new request in it.
  const others = requests.filter(({ id }) => id !== answer.request.id);
  return (
    <SettingsStack>
      <div>
        <BackToHelp />
      </div>
      <SentView replyTo={replyTo} writeTo={answer.writeTo} />
      <RequestList requests={[answer.request, ...others]} />
    </SettingsStack>
  );
}
