'use client';

import { useState, type JSX } from 'react';
import { enrolRoundAction } from '../../courses/_actions/actions';
import { CoursePicker } from '../../courses/_assigned/CoursePicker';
import { DueField } from '../../courses/_due/DueField';
import { useDue } from '../../courses/_due/useDue';
import { enrolInRounds } from '../../courses/_enrol/rounds';
import { BulkDialog } from './BulkDialog';
import type { Chosen } from './choice';
import { CHOOSE_COPY as C, enrolTitle } from './copy';
import { ENROLLED, ENROLLED_WITH_DUE, enrolledAnswers } from './results';
import { useSend } from './useSend';

export interface ChosenDialogProps {
  chosen: Chosen;
  onClose: (allDone: boolean) => void;
}

/** One course for everyone chosen, ten people at a time, one round after another. */
export function EnrollChosen({ chosen, onClose }: ChosenDialogProps): JSX.Element {
  const [course, setCourse] = useState<{ id: string; title: string } | null>(null);
  const due = useDue();
  const sending = useSend(async (ids, onProgress) => {
    const own = due.read();
    const sent = own === null || own.kind === 'none' ? undefined : own;
    const id = course?.id ?? '';
    const results = await enrolInRounds(
      ids,
      (round) => enrolRoundAction(id, round, sent),
      onProgress,
      sent !== undefined,
    );
    return results && enrolledAnswers(results);
  });
  const send = (): void => {
    if (course !== null && due.read() !== null) {
      void sending.start([...chosen.keys()]);
    }
  };
  return (
    <BulkDialog
      title={enrolTitle(chosen.size)}
      chosen={chosen}
      sending={sending}
      words={due.draft.on ? ENROLLED_WITH_DUE : ENROLLED}
      place={course?.title ?? ''}
      send={C.enrolSend}
      running="Enrolling"
      ready={course !== null}
      onSend={send}
      onClose={onClose}
    >
      <CoursePicker picked={course} disabled={false} onPick={setCourse} />
      <DueField due={due} />
    </BulkDialog>
  );
}
