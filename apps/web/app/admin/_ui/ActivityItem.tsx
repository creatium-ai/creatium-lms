import { styled } from '@mui/material/styles';
import type { JSX } from 'react';
import type { ActivityRow } from './activity';
import { AVATAR, Named, Pictured, PlaceLink, Sentence } from './ActivityParts';
import { timeAgo } from './time-ago';

/** How many changes a phone shows: the rest are one tap away, in the audit log. */
const ON_PHONE = 3;
const NARROW = '@container page (max-width: 559.95px)';

const Item = styled('li')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: `${AVATAR}px minmax(0, 1fr) auto`,
  alignItems: 'center',
  columnGap: theme.maker.space.md,
  padding: `${theme.maker.space.sm + 2}px 0`,
  '& + &': { borderTop: `1px solid ${theme.maker.border.default}` },
  // On a phone the time goes under the sentence, so the sentence keeps the width.
  [NARROW]: {
    gridTemplateColumns: `${AVATAR}px minmax(0, 1fr)`,
    alignItems: 'start',
    // The picture stands beside both lines, so a short sentence keeps its time close.
    '& > :first-child': { gridRow: '1 / span 2' },
    '& > time': { gridColumn: 2 },
    [`&:nth-of-type(n + ${ON_PHONE + 1})`]: { display: 'none' },
  },
}));

const Time = styled('time')(({ theme }) => ({
  ...theme.typography.bodySm,
  minHeight: '1lh',
  whiteSpace: 'nowrap',
  color: theme.maker.text.secondary,
}));

/** One change: who did what, to whom, and how long ago. */
export function ActivityItem({ row, now }: { row: ActivityRow; now: Date | null }): JSX.Element {
  return (
    <Item>
      <Pictured {...row} />
      <Sentence>
        <Named name={row.who} madeAt={row.whoMadeAt} /> {row.did}{' '}
        {row.href === null ? (
          <Named name={row.to} madeAt={row.toMadeAt} />
        ) : (
          <PlaceLink href={row.href}>{row.to}</PlaceLink>
        )}
        {row.after ? ` ${row.after}` : null}
      </Sentence>
      <Time dateTime={row.at}>{now ? timeAgo(row.at, now) : null}</Time>
    </Item>
  );
}
