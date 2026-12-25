'use client';

import { styled, type CSSObject, type Theme } from '@mui/material/styles';
import { ShellAccount } from '@open-lms/maker-ui';
import type { JSX, MouseEventHandler } from 'react';
import { MY_LMS_PATH, MY_LMS_TITLE } from '../../_lms/paths';
import { ACCOUNT_PATH, HELP_PATH } from '../_menu/settings-entries';
import { ShellLink } from './parts';
import type { ShellPerson } from './shell-model';

/** The buttons go under the person where they do not fit beside them. */
const Foot = styled('div')(({ theme }) => ({
  display: 'flex',
  flex: '1 1 auto',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: theme.maker.space.sm,
  minWidth: 0,
}));

/** The person is the way to their own account. */
const Person = styled(ShellLink)(({ theme }) => ({
  flex: '1 1 150px',
  minWidth: 0,
  padding: theme.maker.space.xs,
  margin: `0 0 0 -${theme.maker.space.xs}px`,
  borderRadius: theme.maker.corner.controlSm,
  color: 'inherit',
  textDecoration: 'none',
  '&:hover': { background: theme.maker.rail.tileHover },
  '&:focus-visible': { outline: `2px solid ${theme.maker.scale.gold['400']}` },
}));

const rowButton = ({ theme }: { theme: Theme }): CSSObject => {
  const { rail, corner, space, text, scale } = theme.maker;
  return {
    ...theme.typography.label,
    flex: 'none',
    minHeight: 44,
    padding: `0 ${space.sm}px`,
    border: 0,
    borderRadius: corner.controlSm,
    background: rail.tile,
    color: text.onAction,
    cursor: 'pointer',
    '&:hover': { background: rail.tileHover },
    '&:focus-visible': { outline: `2px solid ${scale.gold['400']}`, outlineOffset: 2 },
  };
};
const SignOut = styled('button')(rowButton);
const RowLink = styled(ShellLink)(rowButton, {
  display: 'inline-flex',
  alignItems: 'center',
  textDecoration: 'none',
});

/** Who is signed in, the way to their account and to help, and the way out, in the phone menu. */
export function DrawerAccount(props: {
  person: ShellPerson;
  signOutPath: string | null;
  /** Closes the menu around the link. */
  onLeave: MouseEventHandler<HTMLElement>;
}): JSX.Element {
  const { person, signOutPath } = props;
  return (
    <Foot>
      <Person href={ACCOUNT_PATH} onClick={props.onLeave}>
        <ShellAccount name={person.name} role="Your account" compact={false} />
      </Person>
      {person.manyLms ? <RowLink href={MY_LMS_PATH}>{MY_LMS_TITLE}</RowLink> : null}
      {person.support ? (
        <RowLink href={HELP_PATH} onClick={props.onLeave}>
          Get help
        </RowLink>
      ) : null}
      {signOutPath === null ? null : (
        <form action={signOutPath} method="post">
          <SignOut type="submit">Sign out</SignOut>
        </form>
      )}
    </Foot>
  );
}
