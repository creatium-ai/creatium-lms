'use client';

import GlobalStyles from '@mui/material/GlobalStyles';
import { ThemeProvider, type Theme, type ThemeOptions } from '@mui/material/styles';
import type { BrandLook } from '@open-lms/contracts';
import { createMakerTheme, makerThemeOptions } from '@open-lms/maker-ui';
import { useMemo, type JSX, type ReactNode } from 'react';
import { recolor } from './recolor';
import { familyOf, useCompanyFonts } from './CompanyFonts';

export interface BrandThemeProps {
  /** Null: the standard look. */
  look: BrandLook | null;
  /** An area's own look, over Maker's; the organisation's colors go over both. */
  base?: object;
  children: ReactNode;
}

const asItIs = (outer: Theme): Theme => outer;

function typographyOf(options: ThemeOptions, fontFamily: string): ThemeOptions['typography'] {
  const styles: Record<string, unknown> = {};
  const entries: [string, unknown][] = Object.entries(options.typography ?? {});
  for (const [key, value] of entries) {
    const text = value && typeof value === 'object' && 'fontFamily' in value;
    styles[key] = text ? { ...value, fontFamily } : value;
  }
  return { ...styles, fontFamily };
}

function PageGround({ theme }: { theme: Theme }): JSX.Element {
  const { surface, text } = theme.maker;
  return <GlobalStyles styles={{ body: { backgroundColor: surface.page, color: text.primary } }} />;
}

/**
 * Draws everything inside it in the organisation's colors. The same tree with and
 * without a look: another one would start the page over when an admin publishes the first look.
 */
export function BrandTheme({ look, base, children }: BrandThemeProps): JSX.Element {
  const family = familyOf(useCompanyFonts()?.fonts.Regular);
  const theme = useMemo(() => {
    const options = makerThemeOptions(...(base ? [base] : []));
    if (family) {
      options.typography = typographyOf(options, family);
    }
    const painted = look && recolor(options, look);
    if (painted) {
      return createMakerTheme(...(painted as ThemeOptions[]));
    }
    return base || family ? createMakerTheme(options) : null;
  }, [look, base, family]);
  return (
    <ThemeProvider theme={theme ?? asItIs}>
      {theme && <PageGround theme={theme} />}
      {children}
    </ThemeProvider>
  );
}
