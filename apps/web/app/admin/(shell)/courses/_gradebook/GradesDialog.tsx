import { Dialog } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { GRADES_COPY } from '../../../../_grades/words';
import * as S from '../_learners/dialog-styles';
import { scoresOf, scoreText } from '../_scores/score-words';
import type { GradebookView, PersonGrades } from './load';

interface GradesDialogProps {
  person: PersonGrades;
  categories: Extract<GradebookView, { kind: 'book' }>['categories'];
  enabled: boolean;
  onClose: () => void;
}

/** One person's row of the gradebook, a line for each lesson. */
export function GradesDialog(props: GradesDialogProps): JSX.Element {
  const { person, categories, enabled, onClose } = props;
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
              {score ? scoreText(score) : GRADES_COPY.none}
            </dd>
          </div>
        ))}
      </S.Facts>
    </Dialog>
  );
}
