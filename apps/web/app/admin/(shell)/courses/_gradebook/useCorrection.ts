'use client';

import type { LessonGrade, LessonGradeParams } from '@open-lms/contracts';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { failureText } from '../_copy/reasons';
import { correctGrade, readLessonGrade, type CorrectOutcome } from './correct-actions';
import { CORRECTION_COPY as C } from './correction-copy';
import {
  checkCorrection,
  EMPTY,
  type CorrectionDraft,
  type CorrectionErrors,
} from './correction-draft';

const whyNot = (outcome: Exclude<CorrectOutcome, { kind: 'saved' }>): string =>
  outcome.kind === 'gone' ? C.gone : failureText(outcome, C.changed);

/** The score, undefined while it loads and null when it is not there. */
function useLessonGrade({ courseId, userId, lessonId }: LessonGradeParams) {
  const [grade, setGrade] = useState<LessonGrade | null>();
  const isHere = useRef(true);
  const read = useCallback(async () => {
    const found = await readLessonGrade({ courseId, userId, lessonId }).catch(() => null);
    if (isHere.current) {
      setGrade(found);
    }
  }, [courseId, userId, lessonId]);
  useEffect(() => {
    isHere.current = true;
    void read();
    return () => {
      isHere.current = false;
    };
  }, [read]);
  return { grade, setGrade, read };
}

/** What the trainer typed, and what is wrong with it. */
function useDraft() {
  const [draft, setDraft] = useState<CorrectionDraft>(EMPTY);
  const [errors, setErrors] = useState<CorrectionErrors>({});
  const change = (next: Partial<CorrectionDraft>) => {
    setErrors({});
    setDraft((now) => ({ ...now, ...next }));
  };
  const check = (takesBack: boolean) => {
    const checked = checkCorrection(draft, takesBack);
    setErrors(checked.ok ? {} : checked.errors);
    return checked;
  };
  return { draft, errors, change, check };
}

type Sending = 'save' | 'take_back';
type Said = { tone: 'info' | 'warning'; text: string };

/** Reading one score and correcting it. What was typed stays when the correction is not kept. */
export function useCorrection(of: LessonGradeParams) {
  const router = useRouter();
  const { grade, setGrade, read } = useLessonGrade(of);
  const { check, ...typed } = useDraft();
  const [sending, setSending] = useState<Sending | null>(null);
  const [said, setSaid] = useState<Said | null>(null);
  const send = async (what: Sending): Promise<void> => {
    const checked = check(what === 'take_back');
    if (!checked.ok || !grade || sending !== null) {
      return;
    }
    setSending(what);
    setSaid(null);
    const seen = grade.corrections[0]?.number ?? 0;
    const unsure = { kind: 'unreachable' } as const;
    const outcome = await correctGrade(of, { ...checked.sent, seen }).catch(() => unsure);
    if (outcome.kind === 'saved') {
      setGrade(outcome.grade);
      typed.change(EMPTY);
      setSaid({ tone: 'info', text: C.saved });
      router.refresh();
    } else {
      setSaid({ tone: 'warning', text: whyNot(outcome) });
    }
    if (outcome.kind === 'conflict') {
      await read();
    }
    setSending(null);
  };
  return { grade, ...typed, sending, said, send };
}

export type Correcting = ReturnType<typeof useCorrection>;
