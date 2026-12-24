import { cleanup, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { aPath } from '../../../../../../../test/learning-paths';
import { renderInTheme } from '../../../../../../../test/render';
import { PathDetails } from '../PathDetails';

afterEach(cleanup);

it('says what a learning path is', () => {
  renderInTheme(<PathDetails path={aPath([])} isGiven={false} />);
  expect(screen.getByText(/A learning path is a set of courses people take in order/)).toBeTruthy();
});

it('says a path nobody has is not assigned', () => {
  renderInTheme(<PathDetails path={aPath()} isGiven={false} />);
  expect(screen.getByText('Not assigned')).toBeTruthy();
});

it('says a path somebody has is assigned', () => {
  renderInTheme(<PathDetails path={aPath()} isGiven />);
  expect(screen.getByText('Assigned')).toBeTruthy();
});

it('says nothing of who has it to someone who may not see that', () => {
  renderInTheme(<PathDetails path={aPath()} isGiven={null} />);
  expect(screen.queryByText(/assigned/i)).toBeNull();
});
