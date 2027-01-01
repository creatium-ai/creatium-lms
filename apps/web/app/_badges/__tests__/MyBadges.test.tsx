import type { MyBadge } from '@open-lms/contracts';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { renderInTheme } from '../../../test/render';
import { MyBadges as InPaper } from '../../(learner)/_themes/paper/parts';
import { MyBadges as InStudio } from '../../(learner)/_themes/studio/parts';
import { STANDARD_LOOK } from '../../_brand/palette';
import { badgeColors } from '../colors';

const ITEMS: MyBadge[] = [
  {
    ...{ id: '11111111-1111-4111-8111-111111111111', name: 'First aid', shape: 'star' },
    ...{ about: 'Finished the training.', givenAt: '2026-12-31T08:00:00.000Z' },
  },
];
afterEach(cleanup);

it.each([
  ['paper', InPaper],
  ['studio', InStudio],
])('my badges in %s say what each is for and when it came', (_where, List) => {
  const { container } = renderInTheme(<List items={ITEMS} colors={STANDARD_LOOK} />);
  const row = screen.getByRole('listitem');
  expect(row.textContent).toBe('First aidFinished the training.Given Dec 31, 2026');
  const [shape] = container.querySelectorAll('[data-shape="star"] path');
  expect(shape?.getAttribute('fill')).toBe(STANDARD_LOOK.mainColor);
});

it('shows the picture the company uploaded, and the shape when it does not load', () => {
  const version = '33333333-3333-4333-8333-333333333333';
  const [first] = ITEMS;
  const items = first ? [{ ...first, picture: { version } }] : [];
  const { container } = renderInTheme(<InPaper items={items} colors={STANDARD_LOOK} />);
  const picture = container.querySelector('img');
  expect(picture?.getAttribute('src')).toBe(`/learner-api/me/badge-pictures/${version}`);
  expect(picture?.getAttribute('alt')).toBe('');
  expect(container.querySelector('[data-shape]')).toBeNull();
  if (picture) {
    fireEvent.error(picture);
  }
  expect(container.querySelector('[data-shape="star"]')).toBeTruthy();
});

describe('the colors of a badge', () => {
  it('are those of the company, or ours until it has any', () => {
    const own = { mainColor: '#7A1F3D', accentColor: '#2F6FB0' };
    expect(badgeColors(own)).toEqual(own);
    expect(badgeColors(null)).toEqual(STANDARD_LOOK);
  });
});
