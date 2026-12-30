import { styled } from '@mui/material/styles';

/**
 * Measured box the Recharts surface fills. The surface keeps its old width until the box has been
 * measured again, so a box that got narrower cuts it, or the whole page would scroll sideways.
 */
export const PlotBox = styled('div')({
  width: '100%',
  height: '100%',
  minWidth: 0,
  overflowX: 'clip',
});
