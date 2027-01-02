'use client';

import { styled } from '@mui/material/styles';
import { SHORT_SCREEN } from '@open-lms/maker-ui';
import { PageStack } from '../../../_ui/parts';
import { fadingBar, fullPage } from '../_new/frame-styles';

// Room a browser leaves around a focused control, so that the bar never lies over it.
const CLEAR_OF_BAR = 112;

/** As wide as the step of a new course that shows the same thing. */
export const Page = styled(PageStack)(({ theme }) => {
  return {
    ...fullPage(theme),
    // The short shell already starts at the header inset. Do not subtract the desktop padding.
    [theme.breakpoints.up('md')]: { [SHORT_SCREEN]: { marginTop: 0 } },
    width: '100%',
    maxWidth: 900,
    marginInline: 'auto',
    '& :is(a, button, input, textarea)': { scrollMarginBlock: CLEAR_OF_BAR },
  };
});

export const Body = styled('div')({
  // A lesson named by one long word must not widen the page.
  overflowWrap: 'anywhere',
  display: 'grid',
  alignContent: 'start',
  gap: 20,
  minWidth: 0,
});

/** "Save changes" stays in sight, as a course can be many screens long. */
export const Bar = styled('div')(({ theme }) => ({
  ...fadingBar(theme),
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: theme.maker.space.sm,
  minWidth: 0,
  [SHORT_SCREEN]: { paddingBlock: 6 },
}));

/**
 * The LMS's name is in the corner of this page, and until the column is narrower than the window by
 * enough, the path to the course would lie under it.
 */
export const Head = styled('div')(({ theme }) => ({
  // Without this the page's grid makes it as wide as the course's whole name in the path.
  minWidth: 0,
  // The way out is in the other corner: the path wraps before it.
  '& nav': { paddingRight: 56 },
  [`@media (min-width: ${theme.breakpoints.values.md}px) and (max-width: 1399.95px) and (min-height: 500px)`]:
    { paddingTop: 40 },
}));

/** Both take focus from a script only, so there is nothing to outline. */
export const Title = styled('span')({ '&:focus': { outline: 'none' } });
export const Alert = styled('div')({ '&:focus': { outline: 'none' } });
