import { styled } from '@mui/material/styles';
import { FlyoutLink } from './NavSection.styles';

// Maker admin's card: a square photo, then the name and a line on the page.
export const FlyoutCard = styled(FlyoutLink)(({ theme }) => {
  const { surface, border, corner, space } = theme.maker;
  return {
    flex: 'none',
    padding: space.xs,
    paddingInlineEnd: space.sm,
    border: `1px solid ${border.default}`,
    borderRadius: corner.container,
    background: surface.card,
    '&:hover': { background: surface.tertiaryHover, borderColor: border.bold },
    '&[aria-current="page"]': {
      background: surface.selectedSubtle,
      borderColor: border.selected,
      boxShadow: `inset 0 0 0 1px ${border.selected}`,
    },
    '& > span': { minWidth: 0 },
    '& b': { ...theme.typography.body, display: 'block', fontWeight: 500 },
    '& small': {
      ...theme.typography.bodySm,
      display: 'block',
      marginTop: 2,
      textWrap: 'balance',
      color: theme.maker.text.secondary,
    },
  };
});

export const FlyoutPhoto = styled('img')(({ theme }) => {
  const { surface, corner, additive } = theme.maker;
  const { photo } = additive.shell.flyoutCards;
  return {
    flex: 'none',
    width: photo,
    height: photo,
    objectFit: 'cover',
    borderRadius: corner.controlSm,
    background: surface.actionSecondary,
  };
});
