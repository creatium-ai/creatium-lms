import Card from '@mui/material/Card';
import { ThemeProvider } from '@mui/material/styles';
import { createMakerTheme } from '@open-lms/maker-ui';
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
