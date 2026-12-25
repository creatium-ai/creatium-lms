'use client';

import { Button } from '@open-lms/maker-ui';
import { useState, useTransition, type JSX } from 'react';
import { LmsTab } from '../../_lms/LmsTab';
import { TWO_STEP_RETURN_PATH } from '../_guard/two-step';
import { SignInForm } from '../_ui/StateActions';
import { MessageCard } from '../_ui/StateCard';
import { StateMain } from '../_ui/StateCard.styles';

const SET_UP = 'Set up a one-time code';
const COPY = {
  set_up: {
    title: 'Your role needs a one-time code',
    body: 'Set one up with an authenticator app on your phone. From then on you sign in with a code from it.',
  },
  use: {
    title: 'One step left',
    body: 'Your one-time code is set up. Turn it on for your admin role, then sign in with a new code.',
  },
} as const;
const FAILED = 'That did not work. Try again in a moment.';

const signInAgain = (path: string): string =>
  `${path}?${new URLSearchParams({ again: '1', returnTo: TWO_STEP_RETURN_PATH }).toString()}`;

function TurnOn({ signInPath, turnOn }: Pick<OwnCodeProps, 'signInPath' | 'turnOn'>): JSX.Element {
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  const press = (): void =>
    start(async () => {
      if (await turnOn().catch(() => false)) {
        window.location.assign(signInAgain(signInPath));
      } else {
        setFailed(true);
      }
    });
  return (
    <>
      <Button loading={pending} onClick={press}>
        Turn on and sign in
      </Button>
      <span role="status">{failed && !pending ? FAILED : ''}</span>
    </>
  );
}

export interface OwnCodeProps {
  step: keyof typeof COPY;
  /** The LMS that is open, which every write has to name. */
  lms: string;
  signInPath: string;
  turnOn: () => Promise<boolean>;
}

/** An admin whose role waits for a one-time code, where they can see to it without anyone's help. */
export function OwnCode({ step, lms, signInPath, turnOn }: OwnCodeProps): JSX.Element {
  return (
    <StateMain>
      <LmsTab id={lms} />
      <MessageCard
        icon="shield"
        {...COPY[step]}
        actions={
          step === 'use' ? (
            <TurnOn signInPath={signInPath} turnOn={turnOn} />
          ) : (
            <SignInForm path={signInPath} returnTo={TWO_STEP_RETURN_PATH} setUp label={SET_UP} />
          )
        }
      />
    </StateMain>
  );
}
