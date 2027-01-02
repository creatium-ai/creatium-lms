import type { OutlineLayout } from '@open-lms/contracts';
import { RadioGroup } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { FieldsProps } from './CourseFields';
import { OUTLINE_COPY as C, OUTLINE_LAYOUTS } from './outline-copy';

/** For a course of modules alone: a single thing has no list to lay out. */
export function OutlineField({ values, set, disabled }: FieldsProps): JSX.Element | null {
  return values.outlineLayout === undefined ? null : (
    <RadioGroup
      label={C.label}
      hint={C.hint}
      options={[...OUTLINE_LAYOUTS]}
      value={values.outlineLayout}
      disabled={disabled}
      onChange={(layout) => set({ outlineLayout: layout as OutlineLayout })}
    />
  );
}
