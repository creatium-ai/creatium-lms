import Card from '@mui/material/Card';
import { ThemeProvider, useTheme } from '@mui/material/styles';
import { createMakerTheme, Dialog, MakerProvider } from '@open-lms/maker-ui';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { MakerColors } from '../maker-colors';

afterEach(cleanup);

const radius = () => getComputedStyle(screen.getByText('A card')).borderRadius;

it("changes a card's colors and keeps the shape every other card has", () => {
  render(
    <ThemeProvider theme={createMakerTheme()}>
      <Card>A card</Card>
    </ThemeProvider>,
  );
  const everywhere = radius();
  cleanup();
  render(
    <MakerColors>
      <Card>A card</Card>
    </MakerColors>,
  );
  expect(radius()).toBe(everywhere);
  expect(getComputedStyle(screen.getByText('A card')).backgroundColor).toBe(
    'rgba(255, 255, 255, 0.12)',
  );
});

it('draws what is chosen like its buttons, so the tick shows on the dark glass', () => {
  function Chosen() {
    const { surface, text } = useTheme().maker;
    return <p>{[surface.selected, text.onAction].join(' ')}</p>;
  }
  render(
    <MakerColors>
      <Chosen />
    </MakerColors>,
  );
  expect(screen.getByText('var(--solid, #ffffff) var(--on-solid, #1a1817)')).toBeTruthy();
});

it.each([
  ['Room', MakerColors, 'rgba(255, 255, 255, 0.82)'],
  ['light', MakerProvider, 'rgb(61, 70, 68)'],
] as const)('uses the close icon color for %s', (_name, Theme, color) => {
  render(
    <Theme>
      <Dialog open title="Certificate" onClose={() => {}} />
    </Theme>,
  );

  expect(getComputedStyle(screen.getByRole('button', { name: 'Close' })).color).toBe(color);
});
