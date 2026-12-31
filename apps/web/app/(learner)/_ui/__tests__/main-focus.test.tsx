import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { navigation, resetNavigation } from '../../../../test/next-navigation';
import { useFocusMainOnNavigate } from '../main-focus';
import { MAIN_ID } from '../routes';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);

const scrollTo = vi.fn();

function Frame() {
  useFocusMainOnNavigate();
  return <main id={MAIN_ID} tabIndex={-1} />;
}

beforeEach(() => {
  scrollTo.mockClear();
  vi.stubGlobal('scrollTo', scrollTo);
  window.history.replaceState(null, '', '/courses');
  resetNavigation('/courses');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function openThen(change: () => void) {
  const { rerender } = render(<Frame />);
  change();
  rerender(<Frame />);
}

const goTo = (path: string) => {
  window.history.replaceState(null, '', path);
  navigation.pathname = path;
};

it('starts a new page at its top, with the focus on its content', () => {
  openThen(() => goTo('/courses/1'));
  expect(scrollTo).toHaveBeenCalledExactlyOnceWith(0, 0);
  expect(document.activeElement?.id).toBe(MAIN_ID);
});

it('leaves the focus on the field that the address names', () => {
  goTo('/learner');
  const field = document.body.appendChild(document.createElement('input'));
  field.id = 'find';
  openThen(() => {
    goTo('/courses');
    window.location.hash = '#find';
    field.focus();
  });
  expect(document.activeElement).toBe(field);
  field.remove();
  window.location.hash = '';
});

it('leaves the place in the page to the browser after Back', () => {
  openThen(() => {
    goTo('/learner');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  expect(scrollTo).not.toHaveBeenCalled();
  expect(document.activeElement?.id).toBe(MAIN_ID);
});

it('stays where it is while the page is the same', () => {
  openThen(() => undefined);
  expect(scrollTo).not.toHaveBeenCalled();
});
