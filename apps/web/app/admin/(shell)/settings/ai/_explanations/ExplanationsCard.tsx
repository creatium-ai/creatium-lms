'use client';

import type { LessonExplanations } from '@open-lms/contracts';
import { Notice, SectionCard, Switch } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { useSavedSwitch } from '../_shared/use-saved-switch';
import { explanationsAction } from './actions';

export const EXPLANATIONS_COPY = {
  title: 'Lesson explanations',
  label: 'Learners can ask for a short explanation of a lesson',
  uses: "The lesson's text goes to your company's own AI provider and uses its budget.",
  noKey: 'This needs a provider in use, and a server that lets AI write text.',
} as const;

/** Off until an admin turns it on: it sends lessons out and costs the company money. */
export function ExplanationsCard({ settings }: { settings: LessonExplanations }): JSX.Element {
  const { available, forLearners } = settings;
  const { isOn, saving, problem, change } = useSavedSwitch(forLearners, explanationsAction);
  return (
    <SectionCard title={EXPLANATIONS_COPY.title}>
      <Switch
        label={EXPLANATIONS_COPY.label}
        description={available ? EXPLANATIONS_COPY.uses : EXPLANATIONS_COPY.noKey}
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
