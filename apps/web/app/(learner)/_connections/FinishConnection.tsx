'use client';

import { Button, Notice, PageHeader, Spinner } from '@open-lms/maker-ui';
import type { JSX, ReactNode } from 'react';
import { ActionLink, PageStack } from '../../admin/_ui/parts';
import { Focused } from '../_course/Focused';
import { LOOK_AGAIN } from '../_client/what-is-stored';
import { SETTINGS_PATH, SETTINGS_TITLE } from '../_ui/routes';
import { MAYBE_CONNECTED, NOT_CONNECTED } from './connection-copy';
import { useFinish, type FinishConnectionProps } from './use-finish';

/** What came of it, in place of the page that waited, with the way back. */
function Result({ title, children }: { title: string; children: ReactNode }): JSX.Element {
  return (
    <Focused>
      <PageStack>
        <PageHeader title={title} />
        {children}
        <div>
          <ActionLink href={SETTINGS_PATH}>Back to {SETTINGS_TITLE}</ActionLink>
        </div>
      </PageStack>
    </Focused>
  );
}

/** Hands over the provider's answer once, then goes on to My connections, or says what is wrong. */
export function FinishConnection(props: FinishConnectionProps): JSX.Element {
  const { problem, isUnsure, looking, lookAgain } = useFinish(props);
  if (problem !== null) {
    return (
      <Result title={NOT_CONNECTED}>
        <Notice tone="warning">{problem}</Notice>
      </Result>
    );
  }
  if (isUnsure) {
    return (
      <Result title={MAYBE_CONNECTED.title}>
        <Notice tone="warning">{MAYBE_CONNECTED.text}</Notice>
        <div>
          <Button loading={looking} onClick={() => void lookAgain()}>
            {LOOK_AGAIN}
          </Button>
        </div>
      </Result>
    );
  }
  return (
    <PageStack>
      <PageHeader title="Connecting your account" description="This takes a few seconds." />
      <Spinner label="Connecting" />
    </PageStack>
  );
}
