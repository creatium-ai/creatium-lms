import { styled } from '@mui/material/styles';
import { Avatar } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { When } from '../(shell)/settings/audit-log/_screen/When';
import type { ActivityRow } from './activity';
import { AdminIcon } from './AdminIcon';
import { ShellLink } from './parts';
import { SyncPicture } from './SyncPicture';

// What a change is drawn with, on Home and in the audit log.

export const AVATAR = 36;
const MARK = 20;

const Picture = styled('span')({ position: 'relative', width: AVATAR, height: AVATAR });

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

export const Sentence = styled('span')(({ theme }) => ({
  ...theme.typography.body,
  minWidth: 0,
  overflowWrap: 'anywhere',
  color: theme.maker.scale.ink['700'],
  '& b': { fontWeight: 500, color: theme.maker.text.primary },
}));

/** What the change was about, or where, when this reader can open it. */
export const PlaceLink = styled(ShellLink)(({ theme: { maker } }) => ({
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

/** An empty round for someone who is gone and has no name left to take initials from. */
const NoFace = styled('span')(({ theme }) => ({
  display: 'block',
  width: AVATAR,
  height: AVATAR,
  borderRadius: '50%',
  background: theme.maker.scale.gold['100'],
}));

const Face = ({ who, automatic }: Pick<ActivityRow, 'who' | 'automatic'>): JSX.Element =>
  automatic ? <SyncPicture name={who} /> : <Avatar name={who} />;

interface PicturedProps extends Pick<ActivityRow, 'who' | 'automatic' | 'mark'> {
  isGone?: boolean;
}

/** Who made the change, and a mark for what it was about. The sentence says both in words. */
export function Pictured({ who, automatic, mark, isGone = false }: PicturedProps): JSX.Element {
  return (
    <Picture aria-hidden="true">
      {isGone ? <NoFace /> : <Face who={who} automatic={automatic} />}
      <Mark data-ends={mark.ends}>
        <AdminIcon name={mark.icon} size={11} />
      </Mark>
    </Picture>
  );
}

/** A name, with when it was made for a directory connection that has none. */
export const Named = ({ name, madeAt }: { name: string; madeAt: string | null }): JSX.Element => (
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
