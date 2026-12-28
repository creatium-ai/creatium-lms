'use client';

import { styled } from '@mui/material/styles';
import { Row } from '../../_shared/provider-styles';

export const Days = styled(Row)(({ theme }) => ({
  alignItems: 'flex-start',
  gap: theme.maker.space.lg,
  // Under a note, as far from it as the note is from the head of the card.
  '* + &': { marginTop: theme.maker.space.lg - theme.maker.space.xxs },
}));

export { Legend } from '../../outside-tools/_screen/styles';
export { Privacy as DaysField } from '../../outside-tools/_screen/styles';
export { Row as DayRow } from '../../_shared/provider-styles';
