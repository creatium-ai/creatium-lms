import { styled } from '@mui/material/styles';

export const Body = styled('div')(({ theme }) => ({ display: 'grid', gap: theme.maker.space.lg }));

export const Parts = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.lg,
  [theme.breakpoints.up('md')]: { gridTemplateColumns: '1fr 1fr' },
}));

export const Part = styled('section')(({ theme }) => ({
  display: 'grid',
  alignContent: 'start',
  gap: theme.maker.space.lg,
  padding: theme.maker.space.lg,
}));

export const Heading = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.maker.space.md,
  '& h3': { ...theme.typography.h5, margin: 0 },
}));

export const Clients = styled('dl')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.xs,
  margin: 0,
  marginTop: theme.maker.space.xs,
  '& div': { display: 'flex', alignItems: 'baseline' },
  '& dt': { flex: 'none', width: 72 },
  '& dd': { margin: 0 },
}));
