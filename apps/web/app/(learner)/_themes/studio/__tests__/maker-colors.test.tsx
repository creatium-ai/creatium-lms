import Card from '@mui/material/Card';
import { ThemeProvider, useTheme } from '@mui/material/styles';
import { createMakerTheme, Dialog, FileDrop, MakerProvider, TextField } from '@open-lms/maker-ui';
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

it('writes the name, the hint and the problem of a field light on the dark glass', () => {
  render(
    <MakerColors>
      <TextField label="Issued by" error="Write who gave it" />
      <FileDrop label="File" hint="Up to 5 MB" value={null} onChange={() => {}} />
    </MakerColors>,
  );
  const color = (text: string) => getComputedStyle(screen.getByText(text)).color;
  expect(color('Issued by')).toBe('rgb(255, 255, 255)');
  expect(color('File')).toBe('rgb(255, 255, 255)');
  expect(color('Up to 5 MB')).toBe('rgba(255, 255, 255, 0.82)');
  const problem = screen.getByText('Write who gave it').parentElement as HTMLElement;
  expect(getComputedStyle(problem).color).toBe('rgb(227, 201, 142)');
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
