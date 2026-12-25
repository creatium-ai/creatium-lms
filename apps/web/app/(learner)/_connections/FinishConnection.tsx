'use client';

import { Notice, PageHeader, Spinner } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type JSX } from 'react';
import { ActionLink, PageStack } from '../../admin/_ui/parts';
import { finishSignIn } from '../_client/learner-api';
import { Focused } from '../_course/Focused';
import { SETTINGS_PATH, SETTINGS_TITLE } from '../_ui/routes';
import { backFrom } from './away';
import { finishFailure, refusedBy } from './connection-copy';

export interface FinishConnectionProps {
  state: string;
  code: string;
  /** The person said no at the provider. */
  declined: boolean;
  /** The provider sent them back with an error of any kind. */
  refused: boolean;
}

const DECLINED = 'You did not allow access, so nothing was connected.';
const INCOMPLETE = 'This address is not complete. Connect again from Settings.';

function firstProblem({ state, code, declined, refused }: FinishConnectionProps): string | null {
  if (declined) {
    return DECLINED;
  }
  if (refused) {
    return refusedBy(null);
  }
  return state && code ? null : INCOMPLETE;
}

/** Hands over the provider's answer once, then goes on to My connections, or says what is wrong. */
export function FinishConnection(props: FinishConnectionProps): JSX.Element {
  const { state, code } = props;
  const router = useRouter();
  const [problem, setProblem] = useState(() => firstProblem(props));
  const sent = useRef(problem !== null);
  useEffect(() => {
    // They are back, so Settings has nothing to say about it. It also knows who refused.
    const away = backFrom();
    if (away !== null && props.refused && !props.declined) {
      setProblem(refusedBy(away.name));
    }
    if (sent.current) {
      return;
    }
    sent.current = true;
    void finishSignIn({ state, code }).then((result) =>
      result.ok
        ? router.replace(`${SETTINGS_PATH}?connected=${encodeURIComponent(result.data.provider)}`)
        : setProblem(finishFailure(result.failure)),
    );
  }, [code, router, state, props.refused, props.declined]);
  if (problem === null) {
    return (
      <PageStack>
        <PageHeader title="Connecting your account" description="This takes a few seconds." />
        <Spinner label="Connecting" />
      </PageStack>
    );
  }
  return (
    <Focused>
      <PageStack>
        <PageHeader title="Your account is not connected" />
        <Notice tone="warning">{problem}</Notice>
        <div>
          <ActionLink href={SETTINGS_PATH}>Back to {SETTINGS_TITLE}</ActionLink>
        </div>
      </PageStack>
    </Focused>
  );
}
