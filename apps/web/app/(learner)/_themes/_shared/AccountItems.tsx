import { BookIcon, CalendarIcon, createIcon, ShieldIcon } from '@open-lms/maker-ui';
import type { JSX, MouseEvent, ReactNode } from 'react';
import { MY_LMS_PATH, MY_LMS_TITLE } from '../../../_lms/paths';
import { ADMIN_HOME } from '../../../admin/_menu/menu';
import { AdminIcon } from '../../../admin/_ui/AdminIcon';
import { ShellLink } from '../../../admin/_ui/parts';
import { useUnread } from '../../learner/notifications/Bell';
import { CALENDAR_PATH, CALENDAR_TITLE, LEARNER_HOME, MESSAGES_PATH } from '../../_ui/routes';
import type { LearnerPerson } from '../types';
import { useLook } from './look';

const ICON = { size: 18, strokeWidth: 1.6 };
// Maker has no glyph for it: a door with an arrow out.
const SignOutIcon = createIcon(
  'signOut',
  'M10 4H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h4M15 8l4 4-4 4M19 12h-9',
);

interface LinksProps {
  person: LearnerPerson;
  signOutPath: string | null;
  onChosen: () => void;
}

interface RowProps {
  to: string;
  onChosen: () => void;
  children: ReactNode;
}

const Row = ({ to, onChosen, children }: RowProps): JSX.Element => (
  <ShellLink className={useLook().accountMenu.row} href={to} onClick={onChosen}>
    {children}
  </ShellLink>
);

const SignOut = ({ path }: { path: string }): JSX.Element => (
  <form action={path} method="post">
    <input type="hidden" name="returnTo" value={LEARNER_HOME} />
    <button type="submit" className={useLook().accountMenu.row}>
      <SignOutIcon {...ICON} />
      Sign out
    </button>
  </form>
);

/** After Cancel these rows move up, under the second press of a double click. */
function ignoreSecondPress(event: MouseEvent): void {
  if (event.detail > 1) {
    event.preventDefault();
    event.stopPropagation();
  }
}

export function Links({ person, signOutPath, onChosen }: LinksProps): JSX.Element {
  const { accountMenu: styles, accountLink } = useLook();
  const { href, label, Icon } = accountLink;
  const { messages } = useUnread();
  return (
    <div onMouseDownCapture={ignoreSecondPress} onClickCapture={ignoreSecondPress}>
      <Row to={href} onChosen={onChosen}>
        <Icon {...ICON} />
        {label}
      </Row>
      <Row to={CALENDAR_PATH} onChosen={onChosen}>
        <CalendarIcon {...ICON} />
        {CALENDAR_TITLE}
      </Row>
      {messages ? (
        <Row to={MESSAGES_PATH} onChosen={onChosen}>
          <AdminIcon name="talk" size={ICON.size} />
          Messages
        </Row>
      ) : null}
      {person.hasAdminAccess ? (
        <ShellLink className={styles.row} href={ADMIN_HOME}>
          <ShieldIcon {...ICON} />
          Admin area
        </ShellLink>
      ) : null}
      {person.manyLms ? (
        <ShellLink className={styles.row} href={MY_LMS_PATH}>
          <BookIcon {...ICON} />
          {MY_LMS_TITLE}
        </ShellLink>
      ) : null}
      {signOutPath === null ? null : <SignOut path={signOutPath} />}
    </div>
  );
}
