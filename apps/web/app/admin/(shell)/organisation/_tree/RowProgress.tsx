'use client';

import { styled } from '@mui/material/styles';
import { Meter } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { percentOfAll } from '../../../_ui/percent';
import { PROGRESS_COPY } from '../_copy/org-tree';
import type { Standing } from '../_data/unit-page';
import { PHONE } from './styles';

const Line = styled('span')(({ theme }) => ({
  ...theme.typography.caption,
  position: 'relative',
  gridColumn: '1 / -1',
  gridRow: 4,
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  columnGap: theme.maker.space.sm,
  minWidth: 0,
  marginTop: theme.maker.space.xxs,
  color: theme.maker.text.secondary,
  '& > [aria-hidden]': { flex: 1, minWidth: 48 },
  [PHONE]: { gridColumn: 2, gridRow: 3, marginTop: 0 },
}));

/** Under the share, at its end: whose courses are counted in it. */
const Counted = styled('span')({ flexBasis: '100%', textAlign: 'end' });

interface RowProgressProps {
  standing: Standing;
  /** Whether the numbers have the people of teams inside in them. */
  countsInside: boolean;
}

/** How much of their courses the people of a team have done, on the team's card. */
export function RowProgress({ standing, countsInside }: RowProgressProps): JSX.Element {
  const { enrolments, completed } = standing;
  if (enrolments === 0) {
    return <Line>{PROGRESS_COPY.none}</Line>;
  }
  return (
    <Line>
      <Meter value={completed / enrolments} />
      <span>{`${percentOfAll(completed, enrolments)}${PROGRESS_COPY.done}`}</span>
      {countsInside ? <Counted> {PROGRESS_COPY.inside}</Counted> : null}
    </Line>
  );
}
