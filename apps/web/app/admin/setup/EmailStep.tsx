'use client';

import type { MailSettings } from '@open-lms/contracts';
import { Button, RadioGroup } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { Actions, ProviderCards, Said } from '../(shell)/settings/_shared/provider-styles';
import { OTHER, PROVIDERS } from '../(shell)/settings/email/_screen/account';
import { feedback, PICK } from '../(shell)/settings/email/_screen/copy';
import { LoginFields, SenderFields } from '../(shell)/settings/email/_screen/MailFields';
import { useMailForm, type MailForm } from '../(shell)/settings/email/_screen/useMailForm';
import { Fold } from '../_ui/Fold';
import { EMAIL as C } from './copy';
import * as S from './setup-styles';
import { StepFrame, type StepBase } from './StepFrame';

export interface EmailStepProps extends Omit<StepBase, 'onSkip'> {
  company: string;
  initial: MailSettings;
  onSaved: (saved: MailSettings) => void;
}

function Account({ form }: { form: MailForm }): JSX.Element {
  return (
    <ProviderCards columns={3}>
      <RadioGroup
        label={PICK}
        value={form.provider.value}
        options={PROVIDERS}
        disabled={form.doing !== null}
        onChange={form.pick}
      />
    </ProviderCards>
  );
}

/** Filled in already, from the company's name and the account. Another provider needs the address. */
function Sender({ form }: { form: MailForm }): JSX.Element {
  const { answer, provider, values } = form;
  const wrong =
    answer?.kind === 'invalid' &&
    answer.fields.some((field) => field === 'fromName' || field === 'fromAddress');
  return (
    <Fold title={C.sender} state={values.fromName} alert={wrong || provider === OTHER}>
      <S.Fields>
        <SenderFields form={form} />
      </S.Fields>
    </Fold>
  );
}

function Test({ form }: { form: MailForm }): JSX.Element {
  const testing = form.doing === 'test';
  return (
    <Actions>
      <Said role="status">{testing ? C.testing : feedback(form.answer).status}</Said>
      <Button
        variant="secondary"
        loading={testing}
        disabled={form.doing === 'save'}
        onClick={() => void form.run('test')}
      >
        {C.test}
      </Button>
    </Actions>
  );
}

/** The same fields as Settings > Email. Skip leaves email as it is. */
export function EmailStep(props: EmailStepProps): JSX.Element {
  const { company, initial, onSaved, onNext, ...frame } = props;
  const form = useMailForm(initial, company);
  const save = async () => {
    const said = await form.run('save');
    if (said?.kind === 'saved') {
      onSaved(said.settings);
      onNext();
    }
  };
  return (
    <StepFrame
      {...frame}
      onSkip={onNext}
      step="email"
      title={C.title}
      lead={C.lead}
      busy={form.doing !== null}
      busyLabel={form.doing === 'test' ? C.testing : undefined}
      problem={feedback(form.answer).problem}
      onSubmit={() => void save()}
    >
      <S.Fields>
        <Account form={form} />
        <LoginFields form={form} />
        <Sender form={form} />
        <Test form={form} />
      </S.Fields>
    </StepFrame>
  );
}
