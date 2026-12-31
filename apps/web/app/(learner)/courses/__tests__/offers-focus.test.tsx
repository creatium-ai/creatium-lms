import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { OffersFocus } from '../(list)/OffersFocus';

const page = (failed: boolean, hasRetry = failed) => (
  <>
    <h1>Courses</h1>
    <a href="/progress">Progress</a>
    {hasRetry ? <button type="button">Try again</button> : null}
    <OffersFocus failed={failed} />
  </>
);
afterEach(cleanup);

it('moves to the heading where no course to join is on screen', () => {
  const { rerender } = render(page(true));
  screen.getByRole('button').focus();
  rerender(page(false));
  expect(document.activeElement).toBe(screen.getByRole('heading'));
});

it('leaves the focus with someone who moved on, and where nothing had failed', () => {
  const { rerender } = render(page(true));
  screen.getByRole('link').focus();
  rerender(page(false));
  expect(document.activeElement).toBe(screen.getByRole('link'));
  screen.getByRole('link').blur();
  rerender(page(false));
  expect(document.activeElement).toBe(document.body);
});
