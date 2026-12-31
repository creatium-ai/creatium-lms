'use client';

import { MAX_SURVEY_QUESTIONS } from '@open-lms/contracts';
import { Button, Checkbox, Notice, PlusIcon, Switch } from '@open-lms/maker-ui';
import { useEffect, useRef, useState, type FormEvent, type JSX } from 'react';
import { LeaveUnsaved } from '../_leave/LeaveQuestion';
import { FEEDBACK_COPY as C, REVIEW_COPY } from './copy';
import { dropsWaiting } from './draft';
import { QuestionFields } from './QuestionFields';
import { SavedSettingsReview } from './SavedSettingsReview';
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

function focusWrong(wrong: string | null): void {
  if (wrong !== null) {
    document.getElementById(wrong)?.focus();
  }
}

function useSubmission(feedback: Feedback) {
  const { saving, review } = feedback;
  const keepFocus = useFocusKept(saving);
  const [open, setOpen] = useState(false);
  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (saving) {
      return;
    }
    keepFocus();
    if (review === null) {
      await feedback.readReview();
    } else if (review) {
      setOpen(true);
    } else {
      focusWrong(await feedback.save());
    }
  };
  const replace = async () => {
    const wrong = await feedback.replace();
    setOpen(false);
    focusWrong(wrong);
  };
  return { submit, open, close: () => setOpen(false), replace };
}

function SaveFeedback({ review, saving, isChanged, said }: Feedback): JSX.Element {
  const label = review ? REVIEW_COPY.review : C.save;
  return (
    <S.Row>
      <Button type="submit" loading={saving}>
        {review === null ? REVIEW_COPY.check : label}
      </Button>
      <S.Said role="status">
        {!isChanged && said?.kind === 'saved' ? 'Saved.' : null}
        {!isChanged && said?.kind === 'matched' ? REVIEW_COPY.matched : null}
      </S.Said>
    </S.Row>
  );
}

/** What is asked, all of it in one form with one button. */
export function AskCard({ feedback }: { feedback: Feedback }): JSX.Element {
  const { draft, saving, isChanged, said, review } = feedback;
  const { submit, open, close, replace } = useSubmission(feedback);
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
          {dropsWaiting(draft, review ?? feedback.survey) ? (
            <S.Hint>{C.dropsWaiting}</S.Hint>
          ) : null}
          <Refused said={said} />
          <SaveFeedback {...feedback} />
        </S.Stack>
      </form>
      {review ? (
        <SavedSettingsReview
          survey={review}
          draft={draft}
          open={open}
          saving={saving}
          onClose={close}
          onReplace={() => void replace()}
        />
      ) : null}
      {isChanged ? <LeaveUnsaved isSaving={saving} leave={() => undefined} /> : null}
    </S.Card>
  );
}
