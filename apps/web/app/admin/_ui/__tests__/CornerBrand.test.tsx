import { cleanup, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { renderInTheme } from '../../../../test/render';
import { CornerBrand } from '../CornerBrand';

afterEach(cleanup);

const name = 'W'.repeat(80);

it('keeps the full name available within the space reserved for the corner logo', () => {
  renderInTheme(<CornerBrand logo={null} brand={{ name, picture: null }} />);
  const label = screen.getByText(name);
  expect(getComputedStyle(label.parentElement as HTMLElement).maxWidth).toBe('160px');
  expect(getComputedStyle(label).textOverflow).toBe('ellipsis');
  expect(getComputedStyle(label).whiteSpace).toBe('nowrap');
  expect(label.closest('[title]')?.getAttribute('title')).toBe(name);
});

it('keeps the selected logo and its accessible name', () => {
  renderInTheme(<CornerBrand logo="/own.png" brand={{ name, picture: '/fallback.png' }} />);
  expect(screen.getByRole('img', { name }).getAttribute('src')).toBe('/own.png');
  expect(screen.queryByText(name)).toBeNull();
});
