'use client';

import { COACHES_NOTICE } from '@open-lms/contracts';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { disconnect, letCoachesUse, startSignIn, type ClientFailure } from '../_client/learner-api';
import { leaveTo } from '../_client/leave';
import type { Connector } from '../_learning/model';
import { backFrom, leaveFor } from './away';
import {
  coachesSaid,
  notConnected,
  notFinished,
  removeFailure,
  shareFailure,
  startFailure,
} from './connection-copy';

const REFRESH_MS = 5000;
const REFRESHES = 24;

/** Asks for the page again now and then while a first read is running, for two minutes at most. */
function useRefreshWhileReading(reading: boolean): void {
  const router = useRouter();
  useEffect(() => {
    if (!reading) {
      return;
    }
    let left = REFRESHES;
    const timer = setInterval(() => {
      left -= 1;
      router.refresh();
      if (left === 0) {
        clearInterval(timer);
      }
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [reading, router]);
}

/** A page the browser kept while the person was away signing in comes back as it was left. */
function useOnComeBack(run: () => void): void {
  useEffect(() => {
    const onShow = (event: PageTransitionEvent): void => {
      if (event.persisted) {
        run();
      }
    };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  });
}

/** Says so when the person comes back from a provider without having finished there. */
function useNotFinished(given: readonly Connector[], say: (message: string) => void): void {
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

/** One click at a time: which account it is for, and what it came to. */
function useClick() {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const begin = (provider: string): void => {
    setBusy(provider);
    setFailure(null);
    setDone(null);
  };
  const succeed = (message: string): void => {
    setBusy(null);
    setDone(message);
    router.refresh();
  };
  const fail = ({ code }: ClientFailure, message: string): void => {
    setBusy(null);
    if (code === 'unauthenticated') {
      router.refresh();
      return;
    }
    setFailure(message);
  };
  useOnComeBack(() => {
    setBusy(null);
    router.refresh();
  });
  return { busy, failure, done, begin, succeed, fail, setFailure };
}

export interface Connections {
  items: readonly Connector[];
  /** The id of the one a request is running for. */
  busy: string | null;
  /** What went wrong with the last click, if anything. */
  failure: string | null;
  /** The last thing that worked, to be read out. */
  done: string | null;
  connect: (item: Connector) => Promise<void>;
  remove: (item: Connector) => Promise<void>;
  /** Lets coaches use what is read from it, or stops them. */
  share: (item: Connector, allowed: boolean) => Promise<void>;
}

export function useConnections(given: readonly Connector[]): Connections {
  const { busy, failure, done, begin, succeed, fail, setFailure } = useClick();
  useNotFinished(given, setFailure);
  const [removed, setRemoved] = useState<readonly string[]>([]);
  const [answers, setAnswers] = useState<Readonly<Record<string, boolean>>>({});
  const items = given.map((item) =>
    removed.includes(item.id)
      ? notConnected(item)
      : { ...item, coachesMayUse: answers[item.id] ?? item.coachesMayUse },
  );
  useRefreshWhileReading(items.some(({ reading }) => reading));

  const connect = async ({ id, name, connected }: Connector): Promise<void> => {
    begin(id);
    // Connecting again is no answer about coaches: the one given before stays.
    const result = await startSignIn(id, connected ? undefined : COACHES_NOTICE);
    if (!result.ok) {
      return fail(result.failure, startFailure(result.failure, name));
    }
    leaveFor({ id, name });
    // It stays busy: the browser is on its way to the provider.
    leaveTo(result.data.url);
  };
  const remove = async ({ id, name }: Connector): Promise<void> => {
    begin(id);
    const result = await disconnect(id);
    // "Not found" means it was already gone, such as from another tab.
    if (!result.ok && result.failure.code !== 'not_found') {
      return fail(result.failure, removeFailure(result.failure, name));
    }
    setRemoved((now) => [...now, id]);
    succeed(`${name} is disconnected.`);
  };
  const share = async ({ id, name }: Connector, allowed: boolean): Promise<void> => {
    begin(id);
    const result = await letCoachesUse(id, allowed);
    if (!result.ok) {
      return fail(result.failure, shareFailure(result.failure));
    }
    setAnswers((now) => ({ ...now, [id]: allowed }));
    succeed(coachesSaid(name, allowed));
  };
  return { items, busy, failure, done, connect, remove, share };
}
