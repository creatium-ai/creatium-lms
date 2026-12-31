'use client';

import { ThemeProvider, type ThemeOptions } from '@mui/material/styles';
import { createMakerTheme, makerAdditiveTokens as extra, type MakerSkin } from '@open-lms/maker-ui';
import type { JSX, ReactNode } from 'react';
import { SMALL_TYPE } from '../../../_ui/small-type';

// A dialog is drawn outside the frame, where only a company's own colors are set (`LookOutside`):
// hence the second values.
const TEAL = 'var(--teal, #10454b)';
const TEAL_MID = 'var(--teal-mid, #1c6469)';
const ON_TEAL = 'var(--on-teal, #fff)';
const INK = 'var(--ink, #1d2424)';
const SOFT = 'var(--ink-soft, #565f5e)';
const GLASS = 'rgb(255 255 255 / 80%)';
const LINE = 'rgb(16 69 75 / 16%)';
const CLEAR = 'transparent';
const TITLE = { fontSize: 36, fontWeight: 500, lineHeight: 1.2, letterSpacing: '-0.03em' };

const surface = {
  card: '#FFFFFF',
  overlay: '#FFFFFF',
  inset: GLASS,
  muted: GLASS,
  action: TEAL,
  actionPressed: TEAL_MID,
  actionSecondary: GLASS,
  tertiaryHover: GLASS,
  tertiaryPressed: LINE,
  disabled: LINE,
};
const flat = {
  actionPrimary: 'none',
  actionPrimaryHover: 'none',
  actionPrimaryPressed: 'none',
  actionSecondary: 'none',
  actionSecondaryHover: `linear-gradient(${GLASS}, ${GLASS})`,
  actionSecondaryPressed: `linear-gradient(${LINE}, ${LINE})`,
};
const noShadow = {
  actionDanger: 'none',
  actionDangerHover: 'none',
  soft: 'none',
  actionPrimary: 'none',
  actionPrimaryHover: 'none',
  actionPrimaryPressed: 'none',
  actionSecondary: 'none',
  actionSecondaryHover: 'none',
  actionSecondaryPressed: 'none',
};
const notice = { bg: GLASS, bar: TEAL };

const CORNER = new Map<unknown, number>([
  ['sm', 8],
  ['md', 10],
  ['lg', 12],
]);

/** Squarish buttons: teal for the main one, white for the others. */
const skin: MakerSkin = {
  button: (_theme, { variant, size }) => ({
    borderRadius: CORNER.get(size) ?? 10,
    ...(variant === 'secondary'
      ? {
          color: TEAL,
          background: 'var(--white, #fff)',
          borderColor: 'var(--glass-edge, rgb(234 217 186 / 60%))',
          '&:hover:not(:disabled)': { background: 'var(--cream, #f8ebd0)' },
        }
      : {}),
  }),
  dialog: () => ({ borderRadius: 24 }),
  overlayTitle: () => ({ color: TEAL }),
  pageTitle: () => ({ color: TEAL }),
};

/** The shared parts read Maker's tokens. These are the same tokens in Paper's light glass. */
const colors = {
  maker: {
    skin,
    surface,
    gradients: flat,
    shadows: noShadow,
    text: { primary: INK, secondary: SOFT, onAction: ON_TEAL, disabled: SOFT },
    border: { default: LINE, bold: TEAL, focused: TEAL },
    lozenge: { success: { bg: GLASS, fg: TEAL } },
    scale: {
      teal: { 500: TEAL_MID, 600: TEAL, 700: TEAL, 800: TEAL },
      ink: { 700: SOFT },
      paper: { 400: 'rgb(16 69 75 / 12%)' },
    },
    additive: {
      notice: {
        info: notice,
        neutral: notice,
        warning: { ...notice, bar: 'var(--warning, #e2bc6a)' },
      },
      skeleton: { highlight: LINE },
      card: { surface: surface.card, edge: CLEAR, shadow: { outer: 'none' } },
      shell: { ...extra.shell, pageTitleCompact: { fontSize: 28 } },
    },
  },
  typography: {
    ...SMALL_TYPE,
    pageTitle: TITLE,
    sectionTitle: { ...TITLE, fontSize: 24, lineHeight: 1.3 },
  },
  components: {
    MuiCard: {
      styleOverrides: {
        root: { background: GLASS, borderColor: CLEAR, boxShadow: 'none' },
      },
    },
  },
};

// `ThemeOptions` wants every Maker token; `createMakerTheme` lays these few over the full set.
const theme = createMakerTheme(colors as unknown as ThemeOptions);

export function MakerColors({ children }: { children: ReactNode }): JSX.Element {
  return <ThemeProvider theme={theme}>{children}</ThemeProvider>;
}
