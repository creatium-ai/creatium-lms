'use client';

import { styled, type CSSObject, type Theme } from '@mui/material/styles';
import { Notice } from '@open-lms/maker-ui';

/** An email address or an organisation's name can be one long word. */
export const Wrap = styled('span')(({ theme }) => ({
  color: theme.maker.text.primary,
  fontWeight: theme.typography.fontWeightMedium,
  overflowWrap: 'anywhere',
}));

const PHONE = 'sm';

/** A card's one button: as wide as the card, as on the sign-in page, and on a phone a thumb tall. */
const oneButton = (theme: Theme): CSSObject => ({
  justifySelf: 'stretch',
  display: 'grid',
  gap: theme.maker.space.sm,
  minWidth: 0,
  '& button': { width: '100%' },
  [theme.breakpoints.down(PHONE)]: {
    '& button': { width: '100%', height: theme.maker.controlHeight.lg },
  },
});

export const Action = styled('div')(({ theme }) => oneButton(theme));

/** The same, for a button that is a form of its own. */
export const ActionForm = styled('form')(({ theme }) => oneButton(theme));

export const CardAction = styled(Action)(({ theme }) => ({ marginTop: theme.maker.space.xs }));

/** The fields fill the card, and what belongs to a field stays at the start of it. */
export const Fields = styled('form')(({ theme }) => ({
  justifySelf: 'stretch',
  display: 'grid',
  gap: theme.maker.space.md,
  minWidth: 0,
  marginTop: theme.maker.space.xs,
  textAlign: 'start',
}));

export const FormFoot = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.md,
  minWidth: 0,
  // When it is brought into view, the card's own edge comes with it.
  scrollMarginBlock: theme.maker.space.xl,
}));

/** A problem that is no field's fault belongs to the whole form, so it is centred like the card. */
export const Problem = styled(Notice)(({ theme }) => ({
  textAlign: 'center',
  // Beside the button the message would be a few words wide.
  [theme.breakpoints.down(PHONE)]: {
    flexDirection: 'column',
    alignItems: 'stretch',
    // The notice pulls its button up to sit level with the first line; under the text it must not.
    '& > :last-child': { marginBlock: 0 },
  },
}));
