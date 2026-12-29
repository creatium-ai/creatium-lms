'use client';

import { Button, Dialog, Meter } from '@open-lms/maker-ui';
import type { JSX, ReactNode } from 'react';
import { LocalDate } from '../../../../(learner)/_courses/LocalDate';
import { readableDate } from '../_course/model';
import { DUE_COPY } from '../_due/due-copy';
import { scoreText } from '../_scores/score-words';
import * as S from './dialog-styles';
import { DATES_COPY } from './dates-copy';
import { LEARNERS_COPY as C } from './learners-copy';
import { LessonHistory } from './LessonHistory';
import { LessonScores } from './LessonScores';
import type { LearnerRow } from './model';
import type { LearnerActions } from './useLearnerActions';

export interface LearnerDialogProps {
  courseId: string;
  row: LearnerRow;
  /** Left out for someone who only reads. */
  actions?: LearnerActions;
  onClose: () => void;
}

const Reached = ({ row }: { row: LearnerRow }): JSX.Element => (
  <>
    {row.progress}
    {row.completedAt === null ? null : (
      <>
        {' '}
        <LocalDate iso={row.completedAt} dayFirst />
      </>
    )}
  </>
);

function Head({ row }: { row: LearnerRow }): JSX.Element {
  return row.removed ? (
    <S.Reached>{C.removed}</S.Reached>
  ) : (
    <S.Reached>
      <span>
        <Reached row={row} />
      </span>
      {row.share > 0 ? <Meter value={row.share} /> : null}
    </S.Reached>
  );
}

interface FactProps {
  name: string;
  bad?: boolean;
  /** Nothing to say leaves the line out. */
  children: ReactNode;
}

const Fact = ({ name, bad, children }: FactProps): JSX.Element | null =>
  children === null ? null : (
    <div>
      <dt>{name}</dt>
      <dd data-tone={bad ? 'bad' : undefined}>{children}</dd>
    </div>
  );

/** The score of a course that is not made of lessons; those of lessons have a list of their own. */
function WholeScore({ row }: { row: LearnerRow }): JSX.Element | null {
  const whole = row.scores.find(({ lesson }) => lesson === null);
  return whole ? (
    <Fact name={C.score} bad={whole.verdict === 'failed'}>
      {scoreText(whole)}
    </Fact>
  ) : null;
}

function Facts({ row }: { row: LearnerRow }): JSX.Element {
  const { due, overdue, lastActiveAt } = row;
  return (
    <S.Facts>
      {row.removed ? (
        <Fact name={C.progress}>
          <Reached row={row} />
        </Fact>
      ) : null}
      <WholeScore row={row} />
      <Fact name={C.due} bad={overdue}>
        {due !== null && overdue ? `${due}, ${C.overdue}` : due}
      </Fact>
      <Fact name={row.end?.ended ? DATES_COPY.ended : DATES_COPY.ends}>
        {row.end?.at ? readableDate(row.end.at) : null}
      </Fact>
      <Fact name={C.lastActive}>
        {lastActiveAt === null ? C.nothingYet : <LocalDate iso={lastActiveAt} dayFirst />}
      </Fact>
      <Fact name={C.timeSpent}>{row.watched}</Fact>
      <Fact name={C.enrolled}>
        <LocalDate iso={row.enrolledAt} dayFirst />
      </Fact>
    </S.Facts>
  );
}

function changeWords({ own, end }: LearnerRow): string {
  if (own === undefined) {
    return DATES_COPY.changeEnd;
  }
  return end === undefined ? DUE_COPY.change : DATES_COPY.changeDates;
}

/** Each closes the dialog first: a question, a form or a message on the page comes next. */
function Changes(props: Required<Omit<LearnerDialogProps, 'courseId'>>): JSX.Element {
  const { row, actions, onClose } = props;
  const leaveTo = (next: (row: LearnerRow) => void) => () => {
    onClose();
    next(row);
  };
  if (row.removed) {
    return (
      <S.Changes>
        <Button onClick={leaveTo(actions.start)}>{C.enrolAgain}</Button>
      </S.Changes>
    );
  }
  return (
    <S.Changes>
      {row.own || row.end ? (
        <Button variant="secondary" onClick={leaveTo(actions.changeDue)}>
          {changeWords(row)}
        </Button>
      ) : null}
      <S.RemoveButton variant="tertiary" onClick={leaveTo(actions.start)}>
        {C.removeFromCourse}
      </S.RemoveButton>
    </S.Changes>
  );
}

/** One learner of the course: how they are doing, and what can be changed. */
export function LearnerDialog({
  courseId,
  row,
  actions,
  onClose,
}: LearnerDialogProps): JSX.Element {
  return (
    <Dialog
      open
      phone="sheet"
      title={row.name}
      onClose={onClose}
      actions={actions ? <Changes row={row} actions={actions} onClose={onClose} /> : undefined}
    >
      <Head row={row} />
      <div>
        <Facts row={row} />
        <LessonScores scores={row.scores} />
        <LessonHistory key={row.key} courseId={courseId} row={row} />
      </div>
    </Dialog>
  );
}
