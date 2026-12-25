import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { takePress, useNotedPresses } from '../opened-by-press';

const ONE = '/courses/1/items/1';
const TWO = '/courses/1/items/2';

function Links() {
  useNotedPresses();
  return (
    <>
      <a href={ONE}>
        <span>One</span>
      </a>
      <a href={`${TWO}?from=home`}>Two</a>
      <button type="button">Not a link</button>
    </>
  );
}

/** Next moves the address itself, so nothing here may leave the page. */
const stay = (event: Event) => event.preventDefault();
const goTo = (path: string) => window.history.pushState(null, '', path);
const goBackTo = (path: string) => {
  window.history.replaceState(null, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
};

beforeEach(() => {
  document.addEventListener('click', stay);
  goBackTo('/courses/1');
  render(<Links />);
});
afterEach(() => {
  cleanup();
  document.removeEventListener('click', stay);
});

describe('whether a press opened this page', () => {
  it('is so after a press on its link, on anything inside it', () => {
    fireEvent.click(screen.getByText('One'));
    goTo(ONE);
    expect(takePress()).toBe(true);
  });

  it('is so by keyboard, and for a link with more in its address', async () => {
    screen.getByRole('link', { name: 'Two' }).focus();
    await userEvent.keyboard('{Enter}');
    goTo(TWO);
    expect(takePress()).toBe(true);
  });

  it('is so once: the same press does not open it again', () => {
    fireEvent.click(screen.getByText('One'));
    goTo(ONE);
    takePress();
    expect(takePress()).toBe(false);
  });

  it('is not so after Back or Forward, whatever was pressed before', () => {
    fireEvent.click(screen.getByText('One'));
    goBackTo(ONE);
    expect(takePress()).toBe(false);
  });

  it('is so again for a press after Back', () => {
    goBackTo('/courses/1');
    fireEvent.click(screen.getByText('One'));
    goTo(ONE);
    expect(takePress()).toBe(true);
  });

  it('is not so without a press on a link: loaded anew, or another control', () => {
    goTo(ONE);
    expect(takePress()).toBe(false);
    fireEvent.click(screen.getByRole('button'));
    expect(takePress()).toBe(false);
  });

  it('is so for the last of two quick presses only', () => {
    fireEvent.click(screen.getByText('One'));
    fireEvent.click(screen.getByText('Two'));
    goTo(ONE);
    expect(takePress()).toBe(false);
    goTo(TWO);
    expect(takePress()).toBe(true);
  });
});
