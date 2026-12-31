'use client';

import type { CourseSurvey, SaveSurveyBody } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import { readFeedbackAction, saveFeedbackAction } from './actions';
import type { SaveFeedbackResult } from './change';
import { REVIEW_COPY } from './copy';
import { bodyOf, type Draft } from './draft';
import { forReplacement, matchesSavedSettings, settingsOf } from './review-draft';

const NO_ANSWER = 'The LMS could not be reached, so this may not have been saved. Try again.';

export type Saying = { kind: 'saved' | 'matched' } | { kind: 'refused'; reason: string } | null;

/** A double click must not send a second write before React draws the pending state. */
function usePending() {
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const during = async (work: () => Promise<CourseSurvey | null>) => {
    if (pending.current) {
      return null;
    }
    pending.current = true;
    setSaving(true);
    try {
      return await work();
    } finally {
      pending.current = false;
      setSaving(false);
    }
  };
  return { saving, during };
}

function useSurveyOutcome(source: CourseSurvey) {
  const [survey, setSurvey] = useState(source);
  const [review, setReview] = useState<CourseSurvey | null>();
  const [said, setSaid] = useState<Saying>(null);
  const settled = (current: CourseSurvey, kind: 'saved' | 'matched'): CourseSurvey => {
    setSurvey(current);
    setReview(undefined);
    setSaid({ kind });
    return current;
  };
  const refused = (current: CourseSurvey | null | undefined, reason: string) => {
    if (current !== undefined) {
      setReview(current);
    }
    setSaid({ kind: 'refused', reason });
    return null;
  };
  const afterSave = (wanted: SaveSurveyBody, answer: SaveFeedbackResult | null) => {
    if (answer?.ok) {
      return settled(answer.survey, 'saved');
    }
    if (answer?.review && matchesSavedSettings(wanted, answer.review)) {
      return settled(answer.review, 'matched');
    }
    return refused(answer?.review, answer?.reason ?? NO_ANSWER);
  };
  const afterRead = (draft: Draft, current: CourseSurvey | null) =>
    current && matchesSavedSettings(bodyOf(draft), current)
      ? settled(current, 'matched')
      : refused(current, current ? REVIEW_COPY.changed : REVIEW_COPY.unread);
  return { survey, review, said, clear: () => setSaid(null), afterSave, afterRead };
}

/** Keep an unsent draft separate from the settings offered for review. */
export function useSurveySave(courseId: string, source: CourseSurvey) {
  const { saving, during } = usePending();
  const { survey, review, said, clear, afterSave, afterRead } = useSurveyOutcome(source);
  const save = (draft: Draft, replaced?: CourseSurvey) =>
    during(async () => {
      const wanted = bodyOf(replaced ? forReplacement(draft, replaced) : draft);
      const was = settingsOf(replaced ?? survey);
      clear();
      const answer = await saveFeedbackAction(courseId, { ...wanted, was }).catch(() => null);
      return afterSave(wanted, answer);
    });
  const readReview = (draft: Draft) =>
    during(async () => afterRead(draft, await readFeedbackAction(courseId).catch(() => null)));
  return { survey, review, said, saving, save, readReview };
}
