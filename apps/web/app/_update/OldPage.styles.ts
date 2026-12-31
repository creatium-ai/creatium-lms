import { styled } from '@mui/material/styles';
import { WINDOW_TOP } from '@open-lms/maker-ui';

/** First on the page and in its flow, so at the top it covers nothing, and over open dialogs too. */
export const Bar = styled('div')(({ theme }) => {
  const { space, surface, text } = theme.maker;
  const side = (name: string): string => `max(${space.md}px, env(safe-area-inset-${name}, 0px))`;
  return {
    ...theme.typography.bodySm,
    position: 'sticky',
    top: 0,
    zIndex: theme.zIndex.snackbar,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: `${space.xs}px ${space.md}px`,
    background: surface.inverse,
    color: text.onAction,
    '&[data-shown]': {
      padding: `calc(${space.xs}px + env(safe-area-inset-top, 0px)) ${side('right')} ${space.xs}px ${side('left')}`,
    },
    // The browser never leaves what has the focus behind the bar.
    'html:has(&[data-shown])': { scrollPaddingTop: WINDOW_TOP },
    '& > button': { flex: 'none' },
  };
});
