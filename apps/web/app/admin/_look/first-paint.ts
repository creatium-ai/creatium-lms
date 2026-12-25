import type { CSSObject, Theme } from '@mui/material/styles';
import { SHORT_SCREEN } from '@open-lms/maker-ui';

/**
 * The server cannot measure the window, so it guesses which menu to draw and the browser corrects
 * it once the scripts are there. A wrong guess is never seen: these rules leave that menu out and
 * keep the room of the right one free. They match for no longer than the guess stands.
 */
const windows = ({ breakpoints, maker }: Theme) => {
  const { shortMax } = maker.additive.shell;
  return {
    // The windows that get the phone's menu, as Maker's shell measures them, and the others.
    small: `${breakpoints.down('md')}, (max-height:${shortMax}px)`,
    large: `${breakpoints.up('md')} and (min-height:${shortMax + 0.05}px)`,
  };
};

/** The skip link stays: it is a link, and shows only when focused. */
const CHROME = '& > :not(main, a, style)';

export function firstShell(theme: Theme): CSSObject {
  const { small, large } = windows(theme);
  const { railWidth, frame } = theme.maker.additive.shell;
  return {
    [small]: {
      '&[data-layout="rail"]': {
        gridTemplateColumns: 'minmax(0, 1fr)',
        gridTemplateAreas: '"top" "main"',
        [CHROME]: { display: 'none' },
      },
    },
    [large]: {
      '&[data-layout="phone"]': {
        gridTemplateColumns: `${railWidth + frame * 2}px minmax(0, 1fr)`,
        gridTemplateRows: 'auto minmax(0, 1fr)',
        gridTemplateAreas: '"side top" "side main"',
        [CHROME]: { display: 'none' },
        '&&::after': { content: 'none' },
      },
    },
  };
}

/** `sides` is what the page keeps free beside it next to the rail, `foot` what it does over the tabs. */
export function firstMain(theme: Theme, sides: string, foot: string): CSSObject {
  const { small, large } = windows(theme);
  const { page, phoneBarHeight, phoneBarHeightShort } = theme.maker.additive.shell;
  return {
    [small]: {
      '[data-layout="rail"]:not([data-chrome="none"]) > &': {
        padding: `${phoneBarHeight + page.phone.top}px ${page.phone.side}px ${foot}`,
        [SHORT_SCREEN]: {
          padding: `${phoneBarHeightShort + page.short.top}px ${page.short.side}px ${page.short.bottom}px`,
        },
      },
    },
    [large]: {
      '[data-layout="phone"]:not([data-chrome="none"]) > &': {
        padding: `${page.top}px ${sides} ${page.bottom}px`,
      },
    },
  };
}
