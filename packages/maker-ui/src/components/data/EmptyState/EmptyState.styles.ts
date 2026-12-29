import { styled } from '@mui/material/styles';
import { skin } from '../../internal/skin';

// v14 `.empty`: centred stack, 40px block padding.
export const EmptyRoot = styled('div')(
  ({ theme }) => ({
    display: 'grid',
    justifyItems: 'center',
    gap: theme.maker.space.xs,
    padding: `40px ${theme.maker.space.md}px`,
    textAlign: 'center',
    minWidth: 0,
  }),
  skin('empty'),
);

export const EmptyIcon = styled('span')(
  ({ theme }) => ({
    display: 'grid',
    placeItems: 'center',
    width: 40,
    height: 40,
    marginBottom: theme.maker.space.xxs,
    borderRadius: theme.maker.corner.controlLg,
    background: theme.maker.surface.inset,
    color: theme.maker.text.secondary,
    '& svg': { width: 20, height: 20 },
  }),
  skin('emptyIcon'),
);

/** A name of one long word breaks. Else it makes the block wider than its card, which cuts it off. */
const LONG_WORDS = { minWidth: 0, overflowWrap: 'anywhere' } as const;

export const EmptyTitle = styled('p')(
  ({ theme }) => ({
    ...theme.typography.cardTitle,
    ...LONG_WORDS,
    margin: 0,
    color: theme.maker.text.primary,
  }),
  skin('emptyTitle'),
);

export const EmptyBody = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  ...LONG_WORDS,
  margin: 0,
  maxWidth: 420,
  color: theme.maker.text.secondary,
}));

export const EmptyAction = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  justifyContent: 'center',
  gap: theme.maker.space.xs,
  marginTop: theme.maker.space.xs,
}));
