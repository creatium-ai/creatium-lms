'use client';

import { Button, Notice } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX, type MouseEventHandler, type ReactNode } from 'react';
import { useCalls } from '../_course/calls';
import { NewTabLink } from '../_course/Video.styles';
import { Steps } from './Practice.styles';
import type { Saving } from './refused-result';
import type { PracticeResult } from './use-result';

interface PracticeTroubleProps {
  result: PracticeResult;
  retryUnconfirmed: MouseEventHandler<HTMLButtonElement>;
  /** The session ended early, by the coach's own word. */
  broken: boolean;
  /** Null where this server has no sign-in of its own to link to. */
  signInPath: string | null;
}

/** Comes back to the list, not to this course: starting it there would replace this session. */
const signInAddress = (path: string, returnTo: string): string =>
  `${path}?${new URLSearchParams({ returnTo }).toString()}`;

function InNewTab({ href, children }: { href: string; children: ReactNode }): JSX.Element {
  return (
    <NewTabLink href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </NewTabLink>
  );
}

function SaveAgain({ onClick }: { onClick: MouseEventHandler<HTMLButtonElement> }): JSX.Element {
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
  const { home } = useCalls();
  return (
    <Notice tone="warning">
      Your sign-in ended before your result was saved. Keep this page open, sign in again in a new
      tab, then save it here.
      <Steps>
        {signInPath === null ? null : (
          <InNewTab href={signInAddress(signInPath, home.href)}>Sign in in a new tab</InNewTab>
        )}
        <SaveAgain onClick={onSave} />
      </Steps>
    </Notice>
  );
}

function Unsure({ onSave }: Pick<HeldProps, 'onSave'>): JSX.Element {
  const { home } = useCalls();
  return (
    <Notice tone="warning">
      Either somebody else is signed in now, or this course was started again since. If it is
      somebody else, sign out in a new tab, sign in as yourself, then save it here.
      <Steps>
        <InNewTab href={home.href}>Open {home.title} in a new tab</InNewTab>
        <SaveAgain onClick={onSave} />
      </Steps>
    </Notice>
  );
}

const LOST: Partial<Record<Saving, string>> = {
  elsewhere: 'This course was opened again somewhere else, so this session was not saved.',
  closed: 'This course has closed for you, so the result of this session was not saved.',
};

/** On a phone the coach fills the screen, and the bar at the bottom covers what is just under it. */
function InView({ children }: { children: ReactNode }): JSX.Element {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    root.current?.scrollIntoView({ block: 'center' });
  }, []);
  return <div ref={root}>{children}</div>;
}

function Reason({ result, signInPath, retryUnconfirmed }: PracticeTroubleProps): JSX.Element {
  const { saving, retry } = result;
  if (saving === 'failed') {
    return (
      <Notice tone="warning">
        We could not confirm your result was saved. <SaveAgain onClick={retryUnconfirmed} />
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
  return (
    <Notice tone="warning">
      The session ended early and was not saved. Close it to try again.
    </Notice>
  );
}

/** Why the result of the session is not saved, and what can still be done. */
export function PracticeTrouble(props: PracticeTroubleProps): JSX.Element | null {
  const { saving } = props.result;
  const isWell = saving === 'saving' || saving === 'saved' || (saving === 'none' && !props.broken);
  return isWell ? null : (
    <InView key={saving}>
      <Reason {...props} />
    </InView>
  );
}
