// Layout breakpoints in px (v14 media queries).
/**
 * A phone on its side: wide, but too short for tall chrome. The spec's "short" screen; under 560
 * wide the phone layout applies instead.
 */
export const SHORT_SCREEN = '@media (max-height: 499.95px) and (min-width: 560px)';

/**
 * What the app keeps at the top of the window over everything, such as a bar: it sets
 * `--maker-window-top` on the root. Whatever stays at the top, and every dialog, starts under it.
 */
export const WINDOW_TOP = 'var(--maker-window-top, 0px)';
/** The height that is left for a dialog that takes the whole window. */
export const WINDOW_HEIGHT = `calc(100dvh - ${WINDOW_TOP})`;

export const breakpoints = { xs: 0, sm: 560, md: 760, lg: 1080, xl: 1180 } as const;
