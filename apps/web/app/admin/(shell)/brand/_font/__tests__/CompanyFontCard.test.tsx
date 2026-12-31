import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { CompanyFontCard } from '../CompanyFontCard';

afterEach(cleanup);

it('only says the font where a company cannot have its own', () => {
  const { container } = renderInTheme(<CompanyFontCard />);
  expect(container.textContent).toBe('FontInter');
  expect(screen.queryByRole('button')).toBeNull();
  expect(container.querySelector('svg')).toBeNull();
});

it('keeps the two letters of the sample on one line', () => {
  renderInTheme(<CompanyFontCard preview />);
  fireEvent.click(screen.getByRole('button', { name: 'Change font' }));
  const letters = getComputedStyle(screen.getByText('Aa'));
  expect([letters.whiteSpace, letters.flex]).toEqual(['nowrap', 'none']);
});
