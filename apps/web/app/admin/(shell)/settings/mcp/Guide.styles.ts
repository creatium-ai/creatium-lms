import { styled } from '@mui/material/styles';
import { Steps as StepList } from '../../../../_mcp/ConnectSteps.styles';

export const Body = styled('div')(({ theme }) => ({ display: 'grid', gap: theme.maker.space.lg }));

export const Parts = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.lg,
  [theme.breakpoints.up('md')]: { gridTemplateColumns: '1fr 1fr' },
}));

// These spaces are the most that lets the guide stand on a laptop of 720 px without scrolling.
export const Part = styled('section')(({ theme }) => ({
  display: 'grid',
  alignContent: 'start',
  gap: theme.maker.space.md,
  padding: theme.maker.space.lg,
}));

export const Steps = styled(StepList)(({ theme }) => ({ gap: theme.maker.space.md }));

export const Heading = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.maker.space.md,
  '& h3': { ...theme.typography.h5, margin: 0 },
}));

export const Clients = styled('dl')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.xxs,
  margin: 0,
  marginTop: theme.maker.space.xxs,
  '& div': { display: 'flex', alignItems: 'baseline' },
  '& dt': { flex: 'none', width: 72 },
  '& dd': { margin: 0 },
}));

/** Level with the cross beside it. The dialog itself centres it on the title and the line below. */
export const Turn = styled('div')(({ theme }) => ({ marginBottom: theme.maker.space.sm }));
