'use client';

import { Button, Notice } from '@open-lms/maker-ui';
import type { JSX, ReactNode } from 'react';
import { NewTabLink } from '../_course/Video.styles';
import { MY_COURSES_PATH, MY_COURSES_TITLE } from '../_ui/routes';
import type { Saving } from './refused-result';
import type { PracticeResult } from './use-result';

interface PracticeTroubleProps {
  result: PracticeResult;
  /** The session ended early, by the coach's own word. */
  broken: boolean;
  /** Null where this server has no sign-in of its own to link to. */
  signInPath: string | null;
}

/** Comes back to the list, not to this course: starting it there would replace this session. */
const signInAddress = (path: string): string =>
  `${path}?${new URLSearchParams({ returnTo: MY_COURSES_PATH }).toString()}`;

function InNewTab({ href, children }: { href: string; children: ReactNode }): JSX.Element {
  return (
    <NewTabLink href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </NewTabLink>
  );
}

function SaveAgain({ onClick }: { onClick: () => void }): JSX.Element {
  return (
    <Button size="sm" variant="secondary" onClick={onClick}>
      Save again
    </Button>
  );
}

interface HeldProps {
  signInPath: string | null;
  onSave: () => void;
}

function SignedOut({ signInPath, onSave }: HeldProps): JSX.Element {
  return (
    <Notice tone="warning">
      Your sign-in ended before your result was saved. Keep this page open, sign in again in a new
      tab, then save it here.{' '}
      {signInPath === null ? null : (
        <InNewTab href={signInAddress(signInPath)}>Sign in in a new tab</InNewTab>
      )}{' '}
      <SaveAgain onClick={onSave} />
    </Notice>
  );
}

function Unsure({ onSave }: Pick<HeldProps, 'onSave'>): JSX.Element {
  return (
    <Notice tone="warning">
      Your result was not saved. Either somebody else is signed in now, or this course was started
      again since. If it is somebody else, sign out in a new tab, sign in as yourself, then save it
      here. <InNewTab href={MY_COURSES_PATH}>Open {MY_COURSES_TITLE} in a new tab</InNewTab>{' '}
      <SaveAgain onClick={onSave} />
    </Notice>
  );
}

const LOST: Partial<Record<Saving, string>> = {
  elsewhere: 'This course was opened again somewhere else, so this session was not saved.',
  closed: 'This course has closed for you, so the result of this session was not saved.',
};

/** Why the result of the session is not saved, and what can still be done. */
export function PracticeTrouble(props: PracticeTroubleProps): JSX.Element | null {
  const { result, broken, signInPath } = props;
  const { saving, retry } = result;
  if (saving === 'failed') {
    return (
      <Notice tone="warning">
        Your result did not save. <SaveAgain onClick={retry} />
      </Notice>
    );
  }
  if (saving === 'signed_out') {
    return <SignedOut signInPath={signInPath} onSave={retry} />;
  }
  if (saving === 'unsure') {
    return <Unsure onSave={retry} />;
  }
  if (LOST[saving] !== undefined) {
    return <Notice tone="info">{LOST[saving]}</Notice>;
  }
  return broken && saving === 'none' ? (
    <Notice tone="warning">
      The session ended early and was not saved. Close it to try again.
    </Notice>
  ) : null;
}
