import { screen, within } from '@testing-library/react';

/** The steps of making a course as they are drawn: a number, and none where a check mark is. */
export const stepsShown = (): (string | null)[] =>
  within(screen.getByRole('navigation', { name: 'Steps' }))
    .getAllByRole('button')
    .map((step) => step.textContent);

/** Whether this is the one button that stands out. */
export const isMainButton = (name: string | RegExp): boolean =>
  screen.getByRole('button', { name }).getAttribute('data-variant') === 'primary';
