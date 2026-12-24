import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Outcomes } from '../Outcomes';

const THREE = ['Open a call well', 'Hear the worry behind a price', 'Agree on the next step'];

/** What a phone leaves out. The style that hides it goes by this mark. */
const leftOut = () =>
  screen.getAllByRole('listitem').filter((item) => item.hasAttribute('data-more'));

afterEach(cleanup);

describe('what a learner can do after a course', () => {
  it.each([[[]], [undefined]])('is not there for a course that does not say it', (objectives) => {
    const { container } = render(<Outcomes objectives={objectives} />);
    expect(container.innerHTML).toBe('');
  });

  it('is a named list with one line each', () => {
    render(<Outcomes objectives={THREE} />);
    expect(screen.getByRole('region', { name: 'After this course you can' })).toBeTruthy();
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(THREE);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows three on a phone, and the rest on request', () => {
    render(<Outcomes objectives={[...THREE, 'Close with confidence']} />);
    expect(leftOut().map((item) => item.textContent)).toEqual(['Close with confidence']);
    const all = screen.getByRole('button', { name: 'Show all' });
    expect(all.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(all);
    expect(leftOut()).toEqual([]);
    const fewer = screen.getByRole('button', { name: 'Show fewer' });
    expect(fewer.getAttribute('aria-expanded')).toBe('true');
  });
});
