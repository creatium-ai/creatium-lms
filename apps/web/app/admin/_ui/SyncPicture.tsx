import { styled } from '@mui/material/styles';
import { Avatar } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { AdminIcon } from './AdminIcon';

const ICON = 18;

const Round = styled(Avatar)(({ theme }) => ({
  '&&': { background: theme.maker.scale.paper['400'], color: theme.maker.scale.ink['700'] },
}));

/** A directory in place of a person's initials. Decoration only: the name goes beside it. */
export const SyncPicture = ({ name }: { name: string }): JSX.Element => (
  <Round name={name} picture={<AdminIcon name="refresh" size={ICON} />} />
);
