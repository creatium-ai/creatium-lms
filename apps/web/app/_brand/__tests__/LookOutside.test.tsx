import { cleanup } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { renderInTheme } from '../../../test/render';
import { learnerStyle } from '../learner-colors';
import { LookOutside } from '../LookOutside';

const LOOK = { mainColor: '#0B2545', accentColor: '#EE964B' };
const onBody = () => getComputedStyle(document.body).getPropertyValue('--teal').trim();

afterEach(cleanup);

it("gives a window outside the frame the company's colors, and takes them away again", () => {
  const { unmount } = renderInTheme(<LookOutside look={LOOK} />);
  expect(onBody()).toBe(learnerStyle(LOOK)['--teal']);
  unmount();
  expect(onBody()).toBe('');
});

it('leaves the standard look alone', () => {
  renderInTheme(<LookOutside look={null} />);
  expect(onBody()).toBe('');
});
