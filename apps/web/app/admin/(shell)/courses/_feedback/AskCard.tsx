'use client';

import { MAX_SURVEY_QUESTIONS } from '@open-lms/contracts';
import { Button, Checkbox, Notice, PlusIcon, SectionCard, Switch } from '@open-lms/maker-ui';
import type { FormEvent, JSX } from 'react';
import { LeaveUnsaved } from '../_leave/LeaveQuestion';
import { FEEDBACK_COPY as C } from './copy';
import { QuestionFields } from './QuestionFields';
import * as S from './styles';
import type { Feedback } from './useFeedback';

function Questions({ feedback }: { feedback: Feedback }): JSX.Element {
  const { questions, withNames } = feedback.draft;
  return (
    <>
      {questions.map((question, index) => (
        <QuestionFields key={question.key} {...{ question, index, feedback }} />
      ))}
      {questions.length < MAX_SURVEY_QUESTIONS ? (
        <div>
          <Button type="button" variant="secondary" onClick={feedback.add}>
            <PlusIcon />
            {C.add}
          </Button>
        </div>
      ) : null}
      <Checkbox
        label={C.names}
        description={withNames ? C.named : C.unnamed}
        checked={withNames}
        onChange={(names) => feedback.set({ withNames: names })}
      />
    </>
  );
}

/** What is asked, all of it in one form with one button. */
export function AskCard({ feedback }: { feedback: Feedback }): JSX.Element {
  const { draft, saving, isChanged, said } = feedback;
  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    const wrong = saving ? null : await feedback.save();
    if (wrong !== null) {
      document.getElementById(wrong)?.focus();
    }
  };
  return (
    <SectionCard title={C.questions}>
      <form noValidate onSubmit={(event) => void submit(event)}>
        <S.Stack>
          <Switch
            label={C.ask}
            description={C.askHint}
            checked={draft.enabled}
            onChange={(enabled) => feedback.set({ enabled })}
          />
          {draft.enabled ? <Questions feedback={feedback} /> : null}
          {said?.kind === 'refused' ? (
            <Notice tone="warning" role="alert">
              {said.reason}
            </Notice>
          ) : null}
          <S.Row>
            <Button type="submit" loading={saving}>
              {C.save}
            </Button>
            <S.Said role="status">{said?.kind === 'saved' && !isChanged ? 'Saved.' : ''}</S.Said>
          </S.Row>
        </S.Stack>
      </form>
      {isChanged ? <LeaveUnsaved isSaving={saving} leave={() => undefined} /> : null}
    </SectionCard>
  );
}
