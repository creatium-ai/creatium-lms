import { fireEvent, screen, within } from '@testing-library/react';

export const more = () => screen.getByRole('button', { name: /^More: / });
export const banner = () => within(screen.getByRole('heading', { level: 1 }).closest('section')!);

export function openMore() {
  fireEvent.click(more());
  return within(screen.getByRole('menu', { name: /^More: / }));
}

export function chooseCourseAction(name: string) {
  fireEvent.click(openMore().getByRole('menuitem', { name }));
}
