import { styled } from '@mui/material/styles';
import { Avatar } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { When } from '../(shell)/settings/audit-log/_screen/When';
import type { ActivityRow } from './activity';
import { AdminIcon } from './AdminIcon';
import { ShellLink } from './parts';
import { timeAgo } from './time-ago';

const AVATAR = 36;
const MARK = 20;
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

const Picture = styled('span')({ position: 'relative', width: AVATAR, height: AVATAR });

const Sync = styled(Avatar)(({ theme }) => ({
  '&&': { background: theme.maker.scale.paper['400'], color: theme.maker.scale.ink['700'] },
}));

const Mark = styled('span')(({ theme: { maker } }) => ({
  position: 'absolute',
  right: -5,
  bottom: -5,
  display: 'grid',
  placeItems: 'center',
  width: MARK,
  height: MARK,
  borderRadius: maker.corner.pill,
  border: `2px solid ${maker.surface.card}`,
  boxSizing: 'border-box',
  background: maker.scale.teal['700'],
  color: maker.text.onAction,
  '&[data-ends="true"]': { background: maker.scale.error['700'] },
}));

const Sentence = styled('span')(({ theme }) => ({
  ...theme.typography.body,
  minWidth: 0,
  overflowWrap: 'anywhere',
  color: theme.maker.scale.ink['700'],
  '& b': { fontWeight: 500, color: theme.maker.text.primary },
}));

const Name = styled(ShellLink)(({ theme: { maker } }) => ({
  fontWeight: 500,
  color: maker.text.link,
  textDecoration: 'none',
  borderRadius: maker.corner.controlSm,
  '&:hover': { color: maker.text.linkHover, textDecoration: 'underline', textUnderlineOffset: 3 },
  '&:focus-visible': {
    outline: `${maker.focusRing.width}px solid ${maker.border.focused}`,
    outlineOffset: maker.focusRing.offset,
  },
}));

const Time = styled('time')(({ theme }) => ({
  ...theme.typography.bodySm,
  minHeight: '1lh',
  whiteSpace: 'nowrap',
  color: theme.maker.text.secondary,
}));

/** Who made the change, and a mark for what it was about. The sentence says both in words. */
function Pictured({ who, automatic, mark }: ActivityRow): JSX.Element {
  return (
    <Picture aria-hidden="true">
      {automatic ? (
        <Sync name={who} picture={<AdminIcon name="refresh" size={18} />} />
      ) : (
        <Avatar name={who} />
      )}
      <Mark data-ends={mark.ends}>
        <AdminIcon name={mark.icon} size={11} />
      </Mark>
    </Picture>
  );
}

/** A name, with when it was made for a directory connection that has none. */
const Named = ({ name, madeAt }: { name: string; madeAt: string | null }): JSX.Element => (
  <b>
    {name}
    {madeAt ? (
      <>
        {' '}
        <When at={madeAt} />
      </>
    ) : null}
  </b>
);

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
          <Name href={row.href}>{row.to}</Name>
        )}
        {row.after ? ` ${row.after}` : null}
      </Sentence>
      <Time dateTime={row.at}>{now ? timeAgo(row.at, now) : null}</Time>
    </Item>
  );
}
