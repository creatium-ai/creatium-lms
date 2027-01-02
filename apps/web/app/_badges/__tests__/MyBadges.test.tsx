import type { MyBadge } from '@open-lms/contracts';
import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { renderInTheme } from '../../../test/render';
import { withLook } from '../../(learner)/_themes/_shared/look';
import { MyBadges as Shared } from '../../(learner)/_themes/_shared/MyBadges';
import { MyBadges as InPaper } from '../../(learner)/_themes/paper/parts';
import { LOOK } from '../../(learner)/_themes/studio/look';
import { STANDARD_LOOK } from '../../_brand/palette';
import { badgeColors } from '../colors';

/** The Room look shows it as a part of what comes from the company. */
const InStudio = withLook(LOOK, Shared);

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

describe('the colors of a badge', () => {
  it('are those of the company, or ours until it has any', () => {
    const own = { mainColor: '#7A1F3D', accentColor: '#2F6FB0' };
    expect(badgeColors(own)).toEqual(own);
    expect(badgeColors(null)).toEqual(STANDARD_LOOK);
  });
});
