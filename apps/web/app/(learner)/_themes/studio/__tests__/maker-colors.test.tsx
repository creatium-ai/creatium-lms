import Card from '@mui/material/Card';
import { ThemeProvider } from '@mui/material/styles';
import { createMakerTheme, Dialog, MakerProvider, TextArea } from '@open-lms/maker-ui';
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

it('has light labels on the glass, and dark words in the white field', () => {
  render(
    <MakerColors>
      <TextArea label="Message" />
    </MakerColors>,
  );
  expect(getComputedStyle(screen.getByText('Message')).color).toBe('rgb(255, 255, 255)');
  expect(getComputedStyle(screen.getByRole('textbox')).color).not.toBe('rgb(255, 255, 255)');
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
