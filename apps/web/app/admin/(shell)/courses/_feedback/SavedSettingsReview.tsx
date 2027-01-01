'use client';

import type { CourseSurvey } from '@open-lms/contracts';
import { ConfirmDialog } from '@open-lms/maker-ui';
import { useId, type JSX, type ReactNode } from 'react';

import { KIND_COPY, REVIEW_COPY } from './copy';
import type { Draft } from './draft';
import { changesOf } from './review-changes';
import * as S from './styles';

interface Props {
  survey: CourseSurvey;
  draft: Draft;
  open: boolean;
  saving: boolean;
  onClose: () => void;
  onReplace: () => void;
}

function Part({ title, children }: { title: string; children: ReactNode }): JSX.Element {
  const id = useId();
  return (
    <S.Part aria-labelledby={id}>
      <h3 id={id}>{title}</h3>
      {children}
    </S.Part>
  );
}

function Changes({ draft, survey }: Pick<Props, 'draft' | 'survey'>): JSX.Element {
  const changes = changesOf(draft, survey);
  return (
    <Part title={REVIEW_COPY.changes}>
      {changes.length === 0 ? (
        <p>{REVIEW_COPY.none}</p>
      ) : (
        <ul>
          {changes.map((change, index) => (
            <li key={`${index} ${change}`}>{change}</li>
          ))}
        </ul>
      )}
    </Part>
  );
}

function SavedNow({ survey }: Pick<Props, 'survey'>): JSX.Element {
  return (
    <Part title={REVIEW_COPY.now}>
      <p>{survey.enabled ? 'Feedback is on' : 'Feedback is off'}</p>
      <p>{survey.withNames ? 'Names are shown' : 'Names are hidden'}</p>
      <ol>
        {survey.questions.map((question) => (
          <li key={question.id}>
            <span>{question.text}</span>
            <small>
              {[KIND_COPY[question.kind], ...question.options.map(({ text }) => text)].join(' · ')}
            </small>
          </li>
        ))}
      </ol>
    </Part>
  );
}

/** What is saved now, and what the draft would do to it. */
export function SavedSettingsReview(props: Props): JSX.Element {
  const { survey, draft, open, saving, onClose, onReplace } = props;
  return (
    <ConfirmDialog
      open={open}
      title={REVIEW_COPY.review}
      message={REVIEW_COPY.replacing}
      confirmLabel={REVIEW_COPY.replace}
      tone="danger"
      loading={saving}
      onClose={onClose}
      onConfirm={onReplace}
    >
      <S.Stack>
        <Changes {...{ draft, survey }} />
        <SavedNow survey={survey} />
      </S.Stack>
    </ConfirmDialog>
  );
}
