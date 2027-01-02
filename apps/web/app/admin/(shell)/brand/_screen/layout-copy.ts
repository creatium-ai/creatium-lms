import type { LearnerLayout } from '@open-lms/contracts';

type Options = {
  readonly [Key in keyof LearnerLayout]: readonly { value: LearnerLayout[Key]; label: string }[];
};

const OPTIONS: Options = {
  ground: [
    { value: 'picture', label: 'Picture' },
    { value: 'plain', label: 'Plain color' },
  ],
  text: [
    { value: 'standard', label: 'Standard' },
    { value: 'large', label: 'Large' },
  ],
  spacing: [
    { value: 'standard', label: 'Standard' },
    { value: 'roomy', label: 'Roomy' },
  ],
};

export const LAYOUT_COPY = {
  title: 'Learner pages',
  names: {
    ground: 'Behind the pages',
    text: 'Text in lessons',
    spacing: 'Line spacing in lessons',
  },
  options: OPTIONS,
} as const;
