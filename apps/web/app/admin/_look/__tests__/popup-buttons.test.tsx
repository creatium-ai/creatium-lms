import { Button, createMakerTheme, Dialog, MakerProvider } from '@open-lms/maker-ui';
import { cleanup, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { ADMIN_LOOK } from '..';

const theme = createMakerTheme(ADMIN_LOOK as object);
type Variant = ComponentProps<typeof Button>['variant'];

/** What is painted behind the first of two buttons of a popup. */
function groundOf(variant: Variant): string {
  render(
    <MakerProvider theme={theme}>
      <Dialog
        open
        title="Learner home"
        onClose={() => {}}
        actions={
          <>
            <Button variant={variant}>First</Button>
            <Button variant="tertiary">Second</Button>
          </>
        }
      />
    </MakerProvider>,
  );
  return getComputedStyle(screen.getByRole('button', { name: 'First' })).backgroundColor;
}

function rgbOf(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  return `rgb(${r}, ${g}, ${b})`;
}

afterEach(cleanup);

describe('the first button of a popup', () => {
  const card = rgbOf(theme.maker.surface.card);

  it.each(['primary', 'danger'] as const)('keeps its own color when it is %s', (variant) => {
    expect(groundOf(variant)).not.toBe(card);
  });

  it.each(['secondary', 'tertiary'] as const)('is a plain one when it is %s', (variant) => {
    expect(groundOf(variant)).toBe(card);
  });
});
