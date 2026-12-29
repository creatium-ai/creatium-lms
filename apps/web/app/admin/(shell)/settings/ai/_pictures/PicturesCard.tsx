'use client';

import type { CoursePictureSettings } from '@open-lms/contracts';
import { Notice, SectionCard, Switch } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { UNSURE_MESSAGE } from '../../../../_ui/state-copy';
import { picturesAction, type PicturesAnswer } from './actions';

export const PICTURES_COPY = {
  title: 'Course pictures',
  label: 'Make a picture for new courses',
  uses: (perDay: number): string => `Uses your OpenAI key. Up to ${perDay} a day.`,
  noKey: 'Add an OpenAI key first.',
  failed: 'That was not saved. Try again.',
} as const;

const PROBLEMS: Readonly<Record<Exclude<PicturesAnswer, 'saved'>, string>> = {
  unsure: UNSURE_MESSAGE,
  failed: PICTURES_COPY.failed,
};

/** The one switch there is: each new course gets its own picture, made with the company's key. */
export function PicturesCard({ settings }: { settings: CoursePictureSettings }): JSX.Element {
  const { available, perDay } = settings;
  const [isOn, setIsOn] = useState(settings.forNewCourses);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const change = async (next: boolean) => {
    if (saving) {
      return;
    }
    setSaving(true);
    setProblem(null);
    setIsOn(next);
    const answer = await picturesAction(next).catch((): PicturesAnswer => 'unsure');
    setSaving(false);
    if (answer !== 'saved') {
      setIsOn(!next);
      setProblem(PROBLEMS[answer]);
    }
  };
  return (
    <SectionCard title={PICTURES_COPY.title}>
      <Switch
        label={PICTURES_COPY.label}
        description={available ? PICTURES_COPY.uses(perDay) : PICTURES_COPY.noKey}
        checked={isOn}
        // One that is on can always be turned off.
        disabled={!available && !isOn}
        aria-disabled={saving || undefined}
        onChange={(next) => void change(next)}
      />
      <div role="alert">{problem ? <Notice tone="warning">{problem}</Notice> : null}</div>
    </SectionCard>
  );
}
