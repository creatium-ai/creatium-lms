'use client';

import { Select, Switch } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { AssessmentSkills } from './AssessmentSkills';
import {
  ACTIVITY_OPTIONS,
  activityOf,
  asksToRecord,
  LINK_COPY as C,
  type LinkValues,
} from './link-shown';

export interface LinkFieldsProps {
  values: LinkValues;
  set: (change: Partial<LinkValues>) => void;
  disabled: boolean;
}

/** What a linked lesson is, and whether it opens inside the course page. */
export function LinkFields({ values, set, disabled }: LinkFieldsProps): JSX.Element {
  return (
    <>
      <Select
        label={C.activity}
        options={ACTIVITY_OPTIONS}
        value={values.activity}
        disabled={disabled}
        // Another kind of lesson is asked again.
        onChange={(value) => set({ activity: activityOf(value), mayRecord: false })}
      />
      {values.activity === 'assessment' && (
        <AssessmentSkills
          skillIds={values.skillIds}
          disabled={disabled}
          onChange={(skillIds) => set({ skillIds })}
        />
      )}
      <Switch
        label={C.frame}
        checked={values.openIn === 'frame'}
        disabled={disabled}
        onChange={(on) => set({ openIn: on ? 'frame' : 'tab' })}
      />
      {asksToRecord(values) ? (
        <Switch
          label={C.mayRecord}
          checked={values.mayRecord}
          disabled={disabled}
          onChange={(mayRecord) => set({ mayRecord })}
        />
      ) : null}
    </>
  );
}
