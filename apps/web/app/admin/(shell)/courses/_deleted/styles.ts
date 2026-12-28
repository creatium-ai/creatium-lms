'use client';

import { styled } from '@mui/material/styles';
import { WARNING } from '../../../../_brand/warning';
import { PHONE_CONTENT } from '../../../_list/styles';
import { ShellLink } from '../../../_ui/parts';
import { TouchButton } from '../../../_ui/TouchButton';

export const Rows = styled('ul')({
  listStyle: 'none',
  margin: 0,
  padding: 0,
  minWidth: 0,
  '&[aria-busy="true"]': { opacity: 0.55 },
});

/** The course on the left and what can be done with it on the right; under it on a phone. */
export const Row = styled('li')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: '12px 24px',
  padding: '16px 22px',
  '& + &': { borderTop: `1px solid ${theme.maker.border.default}` },
  [PHONE_CONTENT]: { paddingInline: 0 },
}));

export const About = styled('div')({
  flex: '1 1 320px',
  display: 'grid',
  gap: 2,
  minWidth: 0,
  overflowWrap: 'anywhere',
  [PHONE_CONTENT]: { flexBasis: '100%' },
});

/** As on the cards of the courses. */
export const Name = styled('h2')(({ theme }) => ({
  ...theme.typography.cardTitle,
  margin: 0,
  color: theme.maker.text.primary,
}));

export const Facts = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: 0,
  color: theme.maker.text.secondary,
}));

/** One beside the other, or each on a line of its own: a date never breaks before its year. */
export const Fact = styled('span')({
  display: 'inline-block',
  '&:not(:last-child)::after': { content: '" •"' },
  [PHONE_CONTENT]: { display: 'block', '&:not(:last-child)::after': { content: 'none' } },
});

/** In the color of the message it is a part of, also when that says what went wrong. */
export const InMessage = styled(ShellLink)(({ theme }) => ({
  color: 'inherit',
  textUnderlineOffset: 3,
  borderRadius: theme.maker.corner.controlSm,
  '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: 2 },
}));

/** As wide as in the list of courses, not as the page. */
export const Search = styled('div')({
  width: '100%',
  maxWidth: 360,
  [PHONE_CONTENT]: { maxWidth: 'none' },
});

/** Takes the focus from a row that left the list. */
export const Message = styled('div')({ '&:focus': { outline: 'none' } });

export const Changes = styled('div')({ display: 'flex', flexWrap: 'wrap', gap: 8 });

export const DeleteNow = styled(TouchButton)({
  '&&:not(:disabled)': { color: WARNING.strong },
});
