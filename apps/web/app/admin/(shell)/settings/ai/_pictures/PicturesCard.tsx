'use client';

import type { CoursePictureSettings } from '@open-lms/contracts';
import { Notice, SectionCard, Switch } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { NOT_SAVED, useSavedSwitch } from '../_shared/use-saved-switch';
import { picturesAction } from './actions';

export const PICTURES_COPY = {
  title: 'Course pictures',
  label: 'Make a picture for new courses',
  uses: (perDay: number): string => `Uses your OpenAI key. Up to ${perDay} a day.`,
  noKey: 'Add an OpenAI key first.',
  failed: NOT_SAVED,
} as const;

/** Each new course gets its own picture, made with the company's key. */
export function PicturesCard({ settings }: { settings: CoursePictureSettings }): JSX.Element {
  const { available, perDay } = settings;
  const { isOn, saving, problem, change } = useSavedSwitch(settings.forNewCourses, picturesAction);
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
