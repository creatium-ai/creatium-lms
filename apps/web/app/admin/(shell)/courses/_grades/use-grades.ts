'use client';

import { gradeSettingsOf, type CourseGrading } from '@open-lms/contracts';
import { useState } from 'react';
import { checked, different, draftOf, type Draft, type SavePolicy } from './policy';

type Outcome = 'saving' | 'saved' | 'failed' | 'conflict' | null;

export interface GradesProps {
  courseId: string;
  initial: CourseGrading;
  save: SavePolicy;
}

/** The settings as they are being changed, and what came of saving them. */
export function useGrades({ courseId, initial, save }: GradesProps) {
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(() => draftOf(initial));
  const [outcome, setOutcome] = useState<Outcome>(null);
  const saving = outcome === 'saving';
  const check = checked(draft, saved);
  function edit(change: Partial<Draft>) {
    setOutcome(null);
    setDraft((now) => ({ ...now, ...change }));
  }
  async function submit() {
    if (saving || !check.ok) {
      return;
    }
    setOutcome('saving');
    try {
      const was = gradeSettingsOf(saved);
      const result = await save(courseId, { settings: check.settings, was });
      if (result.kind === 'saved') {
        setSaved(result.grading);
        setDraft(draftOf(result.grading));
      }
      setOutcome(result.kind);
    } catch {
      setOutcome('failed');
    }
  }
  return {
    saved,
    draft,
    edit,
    submit,
    outcome,
    saving,
    problem: check.ok ? null : check.problem,
    changed: different(saved, check),
    cancel: () => edit(draftOf(saved)),
  };
}

export type GradesState = ReturnType<typeof useGrades>;
