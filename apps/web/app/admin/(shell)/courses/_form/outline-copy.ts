import type { OutlineLayout } from '@open-lms/contracts';

interface LayoutOption {
  value: OutlineLayout;
  label: string;
  description: string;
}

/** In the order they are offered. The first is what every course starts with. */
export const OUTLINE_LAYOUTS: readonly LayoutOption[] = [
  {
    value: 'modules',
    label: 'List of modules',
    description: 'Learners open a module to see its lessons.',
  },
  {
    value: 'one_module',
    label: 'One module at a time',
    description: 'It starts at the module they are in. Buttons lead to the others.',
  },
  {
    value: 'lessons',
    label: 'All lessons in one list',
    description: 'Every lesson is in view, under the name of its module.',
  },
];

export const OUTLINE_COPY = {
  label: 'How learners see the lessons',
  hint: 'The Room look keeps its own list and does not change.',
} as const;

export const layoutName = (layout: OutlineLayout | undefined): string =>
  OUTLINE_LAYOUTS.find(({ value }) => value === layout)?.label ?? '';
