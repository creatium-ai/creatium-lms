import { Button, createMakerTheme, Dialog, MakerProvider } from '@open-lms/maker-ui';
import { cleanup, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { ADMIN_LOOK } from '..';

const theme = createMakerTheme(ADMIN_LOOK as object);
type Variant = ComponentProps<typeof Button>['variant'];

/**
 * Which buttons under a popup are painted plain. jsdom does not weigh one style against another,
 * so the color itself is checked in a browser, on the Brand page.
 */
function plainButtons(): string {
  const styles = Object.entries(theme.maker.skin?.dialogFoot?.(theme, {}) ?? {});
  const plain = styles.filter(([, style]) => Object.hasOwn(Object(style), 'background'));
  expect(plain).toHaveLength(1);
  return String(plain[0]?.[0]).replace('&&', '[data-overlay="foot"]');
}

function firstOfTwo(variant: Variant): HTMLElement {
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
  return screen.getByRole('button', { name: 'First' });
}

afterEach(cleanup);

describe('the first button of a popup', () => {
  it.each(['primary', 'danger'] as const)('keeps its own color when it is %s', (variant) => {
    expect(firstOfTwo(variant).matches(plainButtons())).toBe(false);
  });

  it.each(['secondary', 'tertiary'] as const)('is a plain one when it is %s', (variant) => {
    expect(firstOfTwo(variant).matches(plainButtons())).toBe(true);
  });
});
