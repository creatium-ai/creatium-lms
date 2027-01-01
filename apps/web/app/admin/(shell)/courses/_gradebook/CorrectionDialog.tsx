'use client';

import { MAX_MARK_REASON, type GradeCorrection, type LessonGrade } from '@open-lms/contracts';
import { Button, Dialog, Notice, TextField } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import * as F from '../_learners/dialog-styles';
import * as S from '../_hand-ins/styles';
import { exactDate } from '../../people/_invite/invited-when';
import { CORRECTION_COPY as C, reportedText, WHY_NOT } from './correction-copy';
import type { PersonGrades } from './load';
import { useCorrection, type Correcting } from './useCorrection';

interface CorrectionDialogProps {
  courseId: string;
  person: PersonGrades;
  lesson: { id: string; title: string };
  /** Back to all the scores of this person. */
  onBack: () => void;
}

const Fields = ({ draft, errors, change, sending }: Correcting): JSX.Element => (
  <>
    <S.Score>
      <TextField
        label={C.score}
        placeholder={C.scoreExample}
        inputMode="numeric"
        maxLength={3}
        autoComplete="off"
        value={draft.score}
        error={errors.score}
        disabled={sending !== null}
        onChange={(event) => change({ score: event.target.value })}
      />
    </S.Score>
    <TextField
      label={C.reason}
      placeholder={C.reasonExample}
      maxLength={MAX_MARK_REASON}
      autoComplete="off"
      value={draft.reason}
      error={errors.reason}
      disabled={sending !== null}
      onChange={(event) => change({ reason: event.target.value })}
    />
    <S.Quiet>{C.learnerSees}</S.Quiet>
  </>
);

/** Who changed it to what, when and why, the newest first. */
const History = ({ corrections }: { corrections: readonly GradeCorrection[] }): JSX.Element => (
  <section>
    <F.Heading>{C.history}</F.Heading>
    <S.Parts>
      {corrections.map(({ number, score, reason, correctedAt, byName }) => (
        <S.Answer key={number}>
          <S.Heading as="h4">
            {score === null ? C.takenBack : `${score}%`}
            <span>
              {byName ?? C.nobody}, {exactDate(correctedAt)}
            </span>
          </S.Heading>
          <S.Written>{reason}</S.Written>
        </S.Answer>
      ))}
    </S.Parts>
  </section>
);

function Actions({ correcting }: { correcting: Correcting }): JSX.Element {
  const { grade, sending, send } = correcting;
  const isCorrected = (grade?.corrections[0]?.score ?? null) !== null;
  return (
    <>
      {isCorrected ? (
        <Button
          variant="secondary"
          loading={sending === 'take_back'}
          disabled={sending === 'save'}
          busyLabel={C.saving}
          onClick={() => void send('take_back')}
        >
          {C.takeBack}
        </Button>
      ) : null}
      <Button
        loading={sending === 'save'}
        disabled={sending === 'take_back'}
        busyLabel={C.saving}
        onClick={() => void send('save')}
      >
        {C.save}
      </Button>
    </>
  );
}

function Shown({ grade }: { grade: LessonGrade }): JSX.Element {
  const why = grade.notCorrectable && WHY_NOT[grade.notCorrectable];
  return (
    <>
      <F.Facts>
        <div>
          <dt>{C.reported}</dt>
          <dd>{reportedText(grade.reported)}</dd>
        </div>
      </F.Facts>
      {grade.corrections.length > 0 ? <History corrections={grade.corrections} /> : null}
      {why ? <S.Quiet>{why}</S.Quiet> : null}
    </>
  );
}

/** One score of one person: what the lesson said, every correction, and the next one. */
export function CorrectionDialog(props: CorrectionDialogProps): JSX.Element {
  const { courseId, person, lesson, onBack } = props;
  const correcting = useCorrection({ courseId, userId: person.userId, lessonId: lesson.id });
  const { grade, sending, said } = correcting;
  const mayCorrect = grade ? grade.notCorrectable === undefined : false;
  return (
    <Dialog
      open
      phone="sheet"
      title={person.name}
      description={lesson.title}
      busy={sending !== null}
      onClose={onBack}
      actions={
        <>
          <Button variant="tertiary" disabled={sending !== null} onClick={onBack}>
            {C.back}
          </Button>
          {mayCorrect ? <Actions correcting={correcting} /> : null}
        </>
      }
    >
      <S.Parts>
        {grade === undefined ? <S.Quiet role="status">{C.loading}</S.Quiet> : null}
        {grade === null ? <Notice tone="warning">{C.gone}</Notice> : null}
        {grade ? <Shown grade={grade} /> : null}
        {mayCorrect ? <Fields {...correcting} /> : null}
        <div role="alert">{said ? <Notice tone={said.tone}>{said.text}</Notice> : null}</div>
      </S.Parts>
    </Dialog>
  );
}
