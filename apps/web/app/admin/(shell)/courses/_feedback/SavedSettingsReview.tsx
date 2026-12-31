'use client';

import type { CourseSurvey } from '@open-lms/contracts';
import { ConfirmDialog } from '@open-lms/maker-ui';
import type { JSX } from 'react';

import { KIND_COPY, REVIEW_COPY } from './copy';

interface Props {
  survey: CourseSurvey;
  open: boolean;
  saving: boolean;
  onClose: () => void;
  onReplace: () => void;
}

export function SavedSettingsReview({
  survey,
  open,
  saving,
  onClose,
  onReplace,
}: Props): JSX.Element {
  return (
    <ConfirmDialog
      open={open}
      title={REVIEW_COPY.review}
      message="These settings are saved now. Replacing them saves your draft."
      confirmLabel={REVIEW_COPY.replace}
      tone="danger"
      loading={saving}
      onClose={onClose}
      onConfirm={onReplace}
    >
      <p>{survey.enabled ? 'Feedback is on' : 'Feedback is off'}</p>
      <p>{survey.withNames ? 'Names are shown' : 'Names are hidden'}</p>
      <ol>
        {survey.questions.map((question) => (
          <li key={question.id}>
            <span>{question.text}</span> <small>{KIND_COPY[question.kind]}</small>
            {question.options.length ? (
              <ul>
                {question.options.map(({ id, text }) => (
                  <li key={id}>{text}</li>
                ))}
              </ul>
            ) : null}
          </li>
        ))}
      </ol>
    </ConfirmDialog>
  );
}
