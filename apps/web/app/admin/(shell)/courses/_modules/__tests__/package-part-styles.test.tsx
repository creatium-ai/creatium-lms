import { cleanup, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { Area } from '../../_package/styles';
import { Plain } from '../package-part-styles';

afterEach(cleanup);

it('has no corners that cut into the words, as the card is without its padding', () => {
  renderInTheme(
    <Plain>
      <Area data-testid="card">Package file</Area>
    </Plain>,
  );
  const card = getComputedStyle(screen.getByTestId('card'));
  expect([card.padding, card.overflow, card.borderRadius]).toEqual(['0px', 'visible', '0px']);
});
