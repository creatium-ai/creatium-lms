'use client';

import { styled } from '@mui/material/styles';
import { Button, Dialog } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { GRADES_COPY } from '../../../../_grades/words';
import * as S from '../_learners/dialog-styles';
import { scoresOf, scoreText } from '../_scores/score-words';
import { CORRECTION_COPY as C, detailsOf } from './correction-copy';
import { CorrectionDialog } from './CorrectionDialog';
import type { GradebookView, PersonGrades } from './load';

interface GradesDialogProps {
  courseId: string;
  person: PersonGrades;
  categories: Extract<GradebookView, { kind: 'book' }>['categories'];
  enabled: boolean;
  onClose: () => void;
}

/** A score, and behind it the way to what it was and to change it. */
const Scored = styled('span')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  justifyContent: 'flex-end',
  gap: theme.maker.space.sm,
}));

/** One person's row of the gradebook, a line for each lesson that opens. */
export function GradesDialog(props: GradesDialogProps): JSX.Element {
  const { courseId, person, categories, enabled, onClose } = props;
  const [seen, setSeen] = useState<string | null>(null);
  const lesson = person.lines.find(({ id }) => id === seen);
  if (lesson) {
    return <CorrectionDialog {...{ courseId, person, lesson }} onBack={() => setSeen(null)} />;
  }
  return (
    <Dialog open title={scoresOf(person.name)} phone="sheet" onClose={onClose}>
      <S.Facts>
        {enabled ? (
          <div>
            <dt>{GRADES_COPY.grade}</dt>
            <dd>{person.grade ?? GRADES_COPY.none}</dd>
          </div>
        ) : null}
        {categories.map(({ id, name }, index) => (
          <div key={id}>
            <dt>{name}</dt>
            <dd>{person.totals[index] ?? GRADES_COPY.none}</dd>
          </div>
        ))}
        {person.lines.map(({ id, title, score }) => (
          <div key={id}>
            <dt>{title}</dt>
            <dd data-tone={score?.verdict === 'failed' ? 'bad' : undefined}>
              <Scored>
                {score ? scoreText(score) : GRADES_COPY.none}
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label={detailsOf(title)}
                  onClick={() => setSeen(id)}
                >
                  {C.details}
                </Button>
              </Scored>
            </dd>
          </div>
        ))}
      </S.Facts>
    </Dialog>
  );
}
