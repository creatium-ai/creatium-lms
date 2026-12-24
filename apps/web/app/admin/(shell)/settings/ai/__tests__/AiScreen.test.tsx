import { cleanup, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { AiScreen } from '../AiScreen';

afterEach(cleanup);

it('says whose account the AI features use, and so who pays', () => {
  renderInTheme(<AiScreen provider={null} />);
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('AI provider');
  expect(screen.getByText(/^AI features use your own account/)).toBeTruthy();
});
