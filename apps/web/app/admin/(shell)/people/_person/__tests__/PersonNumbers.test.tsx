import type { PersonLearning } from '@open-lms/contracts';
import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { personWith } from '../../../../../../test/me';
import { aPerson } from '../../../../../../test/people';
import { renderInTheme } from '../../../../../../test/render';
import { PersonScreen } from '../PersonScreen';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('../../_actions/actions', () => ({ changePersonAction: vi.fn() }));

/** What the top of the page says of a person with this learning: each number under its name. */
function numbers(learning?: PersonLearning | null): Record<string, string | null> {
  const person = { ...aPerson(), learning };
  renderInTheme(
    <PersonScreen view={{ kind: 'person', person }} viewer={personWith('admin')} added={false} />,
  );
  return Object.fromEntries(
    screen
      .queryAllByRole('term')
      .map((term) => [term.textContent ?? '', term.nextElementSibling?.textContent ?? null]),
  );
}
const NOW = new Date().toISOString();

afterEach(cleanup);

describe('the first three facts of a person', () => {
  it('are the courses done, those in progress and when they last learned', () => {
    expect(numbers({ given: 27, done: 15, inProgress: 3, lastActiveAt: NOW })).toEqual({
      'Courses done': '15 of 27',
      'In progress': '3',
      'Last learned': 'Today',
    });
  });

  it('say so of a person without courses who never learned', () => {
    expect(numbers({ given: 0, done: 0, inProgress: 0, lastActiveAt: null })).toEqual({
      Courses: 'None yet',
      'Last learned': 'Never',
    });
  });

  it('leave out what an older API does not count', () => {
    expect(numbers({ given: 2, done: 1, lastActiveAt: NOW })).toEqual({
      'Courses done': '1 of 2',
      'Last learned': 'Today',
    });
  });

  it.each([[null], [undefined]])('are not there for a viewer who may not see them (%s)', (none) => {
    expect(numbers(none)).toEqual({});
  });
});
