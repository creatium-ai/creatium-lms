'use client';

import { COACHES_NOTICE } from '@open-lms/contracts';
import { useRouter } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useRefreshAfterLeaving } from '../../_ui/useFreshAfterLeaving';
import { requestStateFocus } from '../../admin/_ui/state-focus';
import {
  disconnect,
  letCoachesUse,
  startSignIn,
  type ClientFailure,
  type ClientResult,
} from '../_client/learner-api';
import { leaveTo } from '../_client/leave';
import { mayBeSaved } from '../_client/may-be-saved';
import { useLaterLook } from '../_client/use-later-look';
import type { Connector } from '../_learning/model';
import { backFrom, leaveFor } from './away';
import { coachesAnswer, removal, type Change } from './change';
import { NOBODY_KNOWS, notFinished, notKnown, startFailure } from './connection-copy';
import { useItems, type Items } from './use-items';
import { useOnComeBack } from './use-on-come-back';

/** Says so when the person comes back from a provider without having finished there. */
function useNotFinished(given: Items, say: (message: string) => void): void {
  const look = (): void => {
    const away = backFrom();
    // Connecting again can fail while the account from before still works.
    if (away !== null && given.some(({ id }) => id === away.id)) {
      say(notFinished(away.name));
    }
  };
  useOnComeBack(look);
  // Once, when the page opens: what they left for is forgotten as soon as it is read.
  const first = useRef(look);
  useEffect(() => first.current(), []);
}

interface Told {
  /** The id of the one a request is running for. */
  busy: string | null;
  /** What went wrong with the last click, if anything. */
  failure: string | null;
  /** The last thing that worked, to be read out. */
  done: string | null;
}
interface Click extends Told {
  /** Changes of which nobody knows whether they were made. Only what is stored ends that. */
  unsure: readonly Change[];
  /** Changes that were not made when it was looked, and may be by now: the server goes on. */
  late: readonly Change[];
}
const NOTHING: Told = { busy: null, failure: null, done: null };

const joined = (words: readonly string[]): string | null => words.join(' ') || null;

/** What became of the changes nobody knew of, now that what is stored is read. */
function cameTo(now: Click, stored: Items): Click {
  const open = [...now.unsure, ...now.late];
  const made = open.filter(({ isMade }) => isMade(stored));
  if (now.unsure.length === 0 && made.length === 0) {
    return now;
  }
  const late = open.filter(({ isMade }) => !isMade(stored));
  const done = joined([...(now.done === null ? [] : [now.done]), ...made.map((one) => one.done)]);
  const failure = joined(late.map(({ refused }) => refused));
  return { busy: null, done, failure, unsure: [], late };
}
const besides = (unsure: Click['unsure'], change: Change): Click['unsure'] =>
  unsure.filter(({ id }) => id !== change.id);

const accountTurnedOff = ({ code, status }: ClientFailure): boolean =>
  code === 'deactivated' && status === 403;

/** One click at a time: which account it is for, and what it came to. */
function useClick(onDeactivated: () => void) {
  const router = useRouter();
  const { mark: markStale, clear } = useRefreshAfterLeaving();
  const [click, setClick] = useState<Click>({ ...NOTHING, unsure: [], late: [] });
  const here = useRef(false);
  useLayoutEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  const tell = (news: Partial<Told>): void =>
    setClick(({ unsure }) => ({ ...NOTHING, unsure, late: [], ...news }));
  const made = (change: Change): void =>
    setClick(({ unsure }) => ({
      ...{ ...NOTHING, done: change.done },
      unsure: besides(unsure, change),
      late: [],
    }));
  const doubt = (change: Change): void =>
    setClick((now) => ({ ...now, unsure: [...besides(now.unsure, change), change] }));
  const settle = (stored: Items): void => setClick((now) => cameTo(now, stored));
  const fail = (answer: ClientFailure, failure: string): void => {
    if (accountTurnedOff(answer)) {
      if (here.current) {
        clear();
        onDeactivated();
        requestStateFocus();
        router.refresh();
      }
      return;
    }
    tell(answer.code === 'unauthenticated' ? {} : { failure });
    if (answer.code === 'unauthenticated') {
      router.refresh();
    }
  };
  useOnComeBack(() => setClick((now) => ({ ...now, busy: null })));
  return { click, tell, made, doubt, settle, fail, markStale };
}

export interface Connections extends Told {
  items: Items;
  /** The ids of the ones that may have changed: what is shown of them may be old. */
  unsure: readonly string[];
  /** Asks again what became of the changes. False while nobody knows. */
  lookAgain: () => Promise<boolean>;
  connect: (item: Connector) => Promise<void>;
  remove: (item: Connector) => Promise<void>;
  /** Lets coaches use what is read from it, or stops them. */
  share: (item: Connector, allowed: boolean) => Promise<void>;
}

/** What is shown, and how a change to it is made. */
function useChanges(given: Items, onDeactivated: () => void) {
  const { click, tell, made, doubt, settle, fail, markStale } = useClick(onDeactivated);
  const later = useLaterLook();
  const { items, take, look } = useItems(given, { isBusy: click.busy !== null, seen: settle });

  const lookFor = async (changes: readonly Change[]): Promise<boolean> => {
    tell({ busy: changes[0]?.id ?? '' });
    const stored = await look();
    if (stored === null) {
      tell({ failure: NOBODY_KNOWS });
    } else if (changes.some(({ isMade }) => !isMade(stored))) {
      later.plan(() => void look());
    }
    return stored !== null;
  };
  const make = async (change: Change, send: () => Promise<ClientResult<null>>): Promise<void> => {
    take();
    later.drop();
    tell({ busy: change.id });
    const result = await send();
    if (!result.ok && accountTurnedOff(result.failure)) {
      return fail(result.failure, change.refused);
    }
    markStale();
    if (result.ok) {
      take(change.madeIn);
      made(change);
      // What is said beside the account changes with it.
      return void look();
    }
    if (!mayBeSaved(result.failure)) {
      return fail(result.failure, change.refused);
    }
    doubt(change);
    await lookFor([change]);
  };
  const lookAgain = (): Promise<boolean> => lookFor(click.unsure);
  return { click, items, tell, fail, make, lookAgain, dropLater: later.drop };
}

export function useConnections(given: Items, onDeactivated: () => void): Connections {
  const { click, items, tell, fail, make, lookAgain, dropLater } = useChanges(given, onDeactivated);
  const { busy, failure, done } = click;
  const unsure = click.unsure.map(({ id }) => id);
  useNotFinished(given, (message) => tell({ failure: message }));

  const connect = async ({ id, name, connected }: Connector): Promise<void> => {
    dropLater();
    tell({ busy: id });
    // Connecting again is no answer about coaches: the one given before stays.
    const result = await startSignIn(id, connected ? undefined : COACHES_NOTICE);
    if (!result.ok) {
      return fail(result.failure, startFailure(result.failure, name));
    }
    leaveFor({ id, name });
    // It stays busy: the browser is on its way to the provider.
    leaveTo(result.data.url);
  };
  const remove = (item: Connector): Promise<void> =>
    make(removal(item), async () => {
      const result = await disconnect(item.id);
      // "Not found" means it was already gone, such as from another tab.
      return !result.ok && result.failure.code === 'not_found' ? { ok: true, data: null } : result;
    });
  const share = (item: Connector, allowed: boolean): Promise<void> =>
    make(coachesAnswer(item, allowed), () => letCoachesUse(item.id, allowed));
  return {
    ...{ busy, failure, done, unsure, lookAgain, connect, remove, share },
    items: items.map((item) => (unsure.includes(item.id) ? notKnown(item) : item)),
  };
}
