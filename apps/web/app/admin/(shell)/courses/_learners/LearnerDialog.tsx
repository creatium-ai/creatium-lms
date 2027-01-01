'use client';

import { Button, Dialog, Meter } from '@open-lms/maker-ui';
import type { JSX, ReactNode } from 'react';
import { LocalDate } from '../../../../(learner)/_courses/LocalDate';
import { readableDate } from '../_course/model';
import { DUE_COPY } from '../_due/due-copy';
import { scoreText } from '../_scores/score-words';
import { MARK_COPY } from '../_mark/mark-copy';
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
    {row.renewing ? ` · ${C.renewing}` : null}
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

/** Who marked it as completed, and why. */
const Marked = ({ row: { mark } }: { row: LearnerRow }): JSX.Element | null =>
  mark && (
    <>
      <Fact name={MARK_COPY.markedBy}>{mark.byName ?? MARK_COPY.nobody}</Fact>
      <Fact name={MARK_COPY.why}>{mark.reason}</Fact>
    </>
  );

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
      <Marked row={row} />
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

type LeaveTo = (next: (row: LearnerRow) => void) => () => void;

interface MarkButtonProps {
  row: LearnerRow;
  marks: LearnerActions['marks'];
  leaveTo: LeaveTo;
}

/** None for someone who completed it themselves: nobody changes that. */
function MarkButton({ row, marks, leaveTo }: MarkButtonProps): JSX.Element | null {
  if (row.mark) {
    return (
      <Button variant="secondary" onClick={leaveTo(marks.undo)}>
        {MARK_COPY.undo}
      </Button>
    );
  }
  return row.status === 'completed' ? null : (
    <Button variant="secondary" onClick={leaveTo(marks.mark)}>
      {MARK_COPY.mark}
    </Button>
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
  const leaveTo: LeaveTo = (next) => () => {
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
      <S.Group>
        {row.own || row.end ? (
          <Button variant="secondary" onClick={leaveTo(actions.changeDue)}>
            {changeWords(row)}
          </Button>
        ) : null}
        <MarkButton row={row} marks={actions.marks} leaveTo={leaveTo} />
      </S.Group>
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
        <LessonHistory
          key={row.key}
          courseId={courseId}
          row={row}
          canMark={actions !== undefined}
        />
      </div>
    </Dialog>
  );
}
