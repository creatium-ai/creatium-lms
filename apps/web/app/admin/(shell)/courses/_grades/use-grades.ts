'use client';

import { gradeSettingsOf, type CourseGrading } from '@open-lms/contracts';
import { useState } from 'react';
import {
  broughtUpToDate,
  checked,
  different,
  draftOf,
  type Draft,
  type SavePolicy,
} from './policy';

type Outcome = 'saving' | 'saved' | 'failed' | 'conflict' | null;

export interface GradesProps {
  courseId: string;
  initial: CourseGrading;
  save: SavePolicy;
}

/**
 * What is saved, and the draft of the author. The card stays while the lessons of the course are
 * changed in another tab of the page, and both then take in what the page read again.
 */
function useDraft(initial: CourseGrading) {
  const [read, setRead] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(() => draftOf(initial));
  if (JSON.stringify(read) !== JSON.stringify(initial)) {
    setRead(initial);
    setSaved(initial);
    setDraft((now) => broughtUpToDate(now, saved, initial));
  }
  return { saved, setSaved, draft, setDraft };
}

/** The settings as they are being changed, and what came of saving them. */
export function useGrades({ courseId, initial, save }: GradesProps) {
  const { saved, setSaved, draft, setDraft } = useDraft(initial);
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
    changed: different(saved, draft, check),
    cancel: () => edit(draftOf(saved)),
  };
}

export type GradesState = ReturnType<typeof useGrades>;
