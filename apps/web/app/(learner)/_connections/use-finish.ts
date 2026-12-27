import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { finishSignIn, type ClientFailure } from '../_client/learner-api';
import { mayBeSaved } from '../_client/may-be-saved';
import { whatIsStored } from '../_client/what-is-stored';
import { SETTINGS_PATH } from '../_ui/routes';
import { backFrom } from './away';
import { finishFailure, refusedBy } from './connection-copy';
import { readItems } from './read-items';
import type { Items } from './use-items';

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

/** A last step whose answer was lost, and the provider they left for, if this browser kept it. */
interface Doubt {
  failure: ClientFailure;
  provider: string | undefined;
}

const isConnected =
  (provider: string | undefined) =>
  (stored: Items): boolean =>
    stored.some(({ id, connected, reconnect }) => id === provider && connected && !reconnect);

/** Goes on to Settings once the account is connected, or tells what is known. */
function useOutcome(first: string | null) {
  const router = useRouter();
  const [problem, setProblem] = useState(first);
  const [doubt, setDoubt] = useState<Doubt | null>(null);
  const goOn = (provider: string): void =>
    router.replace(`${SETTINGS_PATH}?connected=${encodeURIComponent(provider)}`);
  const settle = async (open: Doubt): Promise<void> => {
    const { failure, provider } = open;
    const end = await whatIsStored(failure, readItems, isConnected(provider));
    if (end.isMade) {
      goOn(provider ?? '');
    } else if (end.isUnsure || (provider === undefined && mayBeSaved(failure))) {
      setDoubt(open);
    } else {
      setDoubt(null);
      setProblem(finishFailure(end.failure));
    }
  };
  return { problem, doubt, setProblem, goOn, settle };
}

export interface Finish {
  problem: string | null;
  /** True while nobody knows whether the account was connected. */
  isUnsure: boolean;
  looking: boolean;
  lookAgain: () => Promise<void>;
}

/** Hands over the provider's answer once, then goes on to Settings, or says what is wrong. */
export function useFinish(props: FinishConnectionProps): Finish {
  const { state, code, refused, declined } = props;
  const { problem, doubt, setProblem, goOn, settle } = useOutcome(firstProblem(props));
  const [looking, setLooking] = useState(false);
  const sent = useRef(problem !== null);

  const finish = async (provider: string | undefined): Promise<void> => {
    const result = await finishSignIn({ state, code });
    return result.ok ? goOn(result.data.provider) : settle({ failure: result.failure, provider });
  };
  const start = useRef(finish);
  useEffect(() => {
    // They are back, so Settings has nothing to say about it. It also knows who refused.
    const away = backFrom();
    if (away !== null && refused && !declined) {
      setProblem(refusedBy(away.name));
    }
    if (!sent.current) {
      sent.current = true;
      void start.current(away?.id);
    }
  }, [refused, declined, setProblem]);

  const lookAgain = async (): Promise<void> => {
    if (doubt !== null) {
      setLooking(true);
      await settle(doubt);
      setLooking(false);
    }
  };
  return { problem, isUnsure: doubt !== null, looking, lookAgain };
}
