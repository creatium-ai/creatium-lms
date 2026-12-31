'use client';

import { MAX_SURVEY_QUESTIONS } from '@open-lms/contracts';
import { Button, Checkbox, Notice, PlusIcon, Switch } from '@open-lms/maker-ui';
import { useEffect, useRef, type FormEvent, type JSX } from 'react';
import { LeaveUnsaved } from '../_leave/LeaveQuestion';
import { FEEDBACK_COPY as C } from './copy';
import { dropsWaiting } from './draft';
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
          <Button
            type="button"
            variant="secondary"
            startIcon={<PlusIcon />}
            disabled={feedback.saving}
            onClick={feedback.add}
          >
            {C.add}
          </Button>
        </div>
      ) : null}
      <Checkbox
        label={C.names}
        description={<S.Hint>{withNames ? C.named : C.unnamed}</S.Hint>}
        checked={withNames}
        disabled={feedback.saving}
        onChange={(names) => feedback.set({ withNames: names })}
      />
    </>
  );
}

/** A field is off while it is saved, which takes the focus from it. This gives it back. */
function useFocusKept(saving: boolean): () => void {
  const last = useRef<Element | null>(null);
  useEffect(() => {
    if (
      !saving &&
      document.activeElement === document.body &&
      last.current instanceof HTMLElement
    ) {
      last.current.focus();
    }
  }, [saving]);
  return () => {
    last.current = document.activeElement;
  };
}

const Refused = ({ said }: Pick<Feedback, 'said'>): JSX.Element | null =>
  said?.kind === 'refused' ? (
    <Notice tone="warning" role="alert">
      {said.reason}
    </Notice>
  ) : null;

/** What is asked, all of it in one form with one button. */
export function AskCard({ feedback }: { feedback: Feedback }): JSX.Element {
  const { draft, saving, isChanged, said } = feedback;
  const keepFocus = useFocusKept(saving);
  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    keepFocus();
    const wrong = saving ? null : await feedback.save();
    if (wrong !== null) {
      document.getElementById(wrong)?.focus();
    }
  };
  return (
    <S.Card title={C.questions}>
      <form noValidate onSubmit={(event) => void submit(event)}>
        <S.Stack>
          <Switch
            label={C.ask}
            description={<S.Hint>{C.askHint}</S.Hint>}
            checked={draft.enabled}
            disabled={saving}
            onChange={(enabled) => feedback.set({ enabled })}
          />
          {draft.enabled ? <Questions feedback={feedback} /> : null}
          {dropsWaiting(draft, feedback.survey) ? <S.Hint>{C.dropsWaiting}</S.Hint> : null}
          <Refused said={said} />
          <S.Row>
            <Button type="submit" loading={saving}>
              {C.save}
            </Button>
            <S.Said role="status">{said?.kind === 'saved' && !isChanged ? 'Saved.' : ''}</S.Said>
          </S.Row>
        </S.Stack>
      </form>
      {isChanged ? <LeaveUnsaved isSaving={saving} leave={() => undefined} /> : null}
    </S.Card>
  );
}
