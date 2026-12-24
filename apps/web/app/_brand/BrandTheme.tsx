'use client';

import GlobalStyles from '@mui/material/GlobalStyles';
import { ThemeProvider, type Theme, type ThemeOptions } from '@mui/material/styles';
import type { BrandLook } from '@open-lms/contracts';
import { createMakerTheme, makerThemeOptions } from '@open-lms/maker-ui';
import { useMemo, type JSX, type ReactNode } from 'react';
import { recolor } from './recolor';

export interface BrandThemeProps {
  /** Null: the standard look. */
  look: BrandLook | null;
  /** An area's own look, over Maker's; the organisation's colors go over both. */
  base?: object;
  children: ReactNode;
}

const asItIs = (outer: Theme): Theme => outer;

function PageGround({ theme }: { theme: Theme }): JSX.Element {
  const { surface, text } = theme.maker;
  return <GlobalStyles styles={{ body: { backgroundColor: surface.page, color: text.primary } }} />;
}

/**
 * Draws everything inside it in the organisation's colors. The same tree with and
 * without a look: another one would start the page over when an admin publishes the first look.
 */
export function BrandTheme({ look, base, children }: BrandThemeProps): JSX.Element {
  const theme = useMemo(() => {
    const options = makerThemeOptions(...(base ? [base] : []));
    const painted = look && recolor(options, look);
    if (painted) {
      return createMakerTheme(...(painted as ThemeOptions[]));
    }
    return base ? createMakerTheme(options) : null;
  }, [look, base]);
  return (
    <ThemeProvider theme={theme ?? asItIs}>
      {theme && <PageGround theme={theme} />}
      {children}
    </ThemeProvider>
  );
}
