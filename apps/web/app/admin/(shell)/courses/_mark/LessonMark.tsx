'use client';

import { MarkLessonBody, MAX_MARK_REASON, type LessonMark as Mark } from '@open-lms/contracts';
import { Button, ConfirmDialog, TextField } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { exactDate } from '../../people/_invite/invited-when';
import * as S from './lesson-mark-styles';
import { LESSON_MARK_COPY as C, markedBy, undoLesson } from './lesson-mark-copy';
import { MARK_COPY } from './mark-copy';
import { useLessonMark, type HistoryLesson, type LessonMarking } from './useLessonMark';

interface LessonMarkProps {
  lesson: HistoryLesson;
  /** Left out for someone who only reads. */
  marking?: LessonMarking;
}

interface ReasonProps {
  title: string;
  saving: boolean;
  onSave: (reason: string) => void;
  onCancel: () => void;
}

/** Why it counts as completed. It stands in the lesson itself: the dialog around it stays open. */
function Reason({ title, saving, onSave, onCancel }: ReasonProps): JSX.Element {
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const isRight = MarkLessonBody.safeParse({ reason }).success;
  const save = () => {
    setTried(true);
    if (isRight) {
      onSave(reason.trim());
    }
  };
  return (
    <S.Form role="group" aria-label={`${C.mark}: ${title}`}>
      <TextField
        autoFocus
        label={MARK_COPY.reason}
        hint={MARK_COPY.reasonHint}
        placeholder={MARK_COPY.reasonExample}
        value={reason}
        maxLength={MAX_MARK_REASON}
        autoComplete="off"
        disabled={saving}
        error={tried && !isRight ? MARK_COPY.reasonWrong : undefined}
        onChange={(event) => setReason(event.target.value)}
      />
      <S.Actions>
        <Button loading={saving} busyLabel={MARK_COPY.marking} onClick={save}>
          {C.mark}
        </Button>
        <Button variant="tertiary" disabled={saving} onClick={onCancel}>
          {MARK_COPY.cancel}
        </Button>
      </S.Actions>
    </S.Form>
  );
}

const Marked = ({ mark }: { mark: Mark }): JSX.Element => (
  <S.Marked>
    <span>{markedBy(mark.byName, exactDate(mark.markedAt))}</span>
    <span>{`${MARK_COPY.why}: ${mark.reason}`}</span>
  </S.Marked>
);

function Marking({ lesson, marking }: Required<LessonMarkProps>): JSX.Element {
  const [open, setOpen] = useState(false);
  const { mark, saving } = useLessonMark(lesson, marking);
  return open ? (
    <Reason
      title={lesson.title}
      saving={saving}
      onSave={(reason) => void mark(reason)}
      onCancel={() => setOpen(false)}
    />
  ) : (
    <Button
      variant="secondary"
      aria-label={`${C.mark}: ${lesson.title}`}
      onClick={() => setOpen(true)}
    >
      {C.mark}
    </Button>
  );
}

interface UndoingProps extends Required<LessonMarkProps> {
  markId: string;
}

function Undoing({ lesson, marking, markId }: UndoingProps): JSX.Element {
  const [open, setOpen] = useState(false);
  const { undo, saving } = useLessonMark(lesson, marking);
  return (
    <>
      <Button
        variant="secondary"
        aria-label={`${C.undo}: ${lesson.title}`}
        onClick={() => setOpen(true)}
      >
        {C.undo}
      </Button>
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        onConfirm={() => void undo(markId)}
        title={undoLesson(lesson.title)}
        message={marking.isCourseCompleted ? `${C.undoBody} ${C.courseStays}` : C.undoBody}
        confirmLabel={C.undo}
        loading={saving}
      />
    </>
  );
}

/**
 * Nobody marks what the person finished themselves, and a course that is one lesson has only its
 * own mark. What they did before a renewal of their certificate is to do again. An API from before marks sends none at all, and could not save one.
 */
function canBeMarked({ id, mark, attempt, earlier }: HistoryLesson, courseId: string): boolean {
  const isOpen = earlier ?? (mark === null && !attempt?.completedAt);
  return isOpen && id !== courseId;
}

/** The one change there is to make: to mark it, or to undo the mark that counts. */
function Change({ lesson, marking }: Required<LessonMarkProps>): JSX.Element | null {
  const { mark } = lesson;
  if (canBeMarked(lesson, marking.courseId)) {
    return <Marking {...{ lesson, marking }} />;
  }
  return mark ? <Undoing key={mark.id} {...{ lesson, marking }} markId={mark.id} /> : null;
}

/** Who marked a lesson as completed, and the way to do so or to undo it. */
export function LessonMark({ lesson, marking }: LessonMarkProps): JSX.Element | null {
  const { mark, earlier } = lesson;
  const isOpen = marking && canBeMarked(lesson, marking.courseId);
  return mark || earlier || isOpen ? (
    <S.Block>
      {mark ? <Marked mark={mark} /> : null}
      {earlier ? <span>{C.earlier}</span> : null}
      {marking ? <Change {...{ lesson, marking }} /> : null}
    </S.Block>
  ) : null;
}
