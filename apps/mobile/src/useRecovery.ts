import { useEffect, useRef, useState } from 'react';
import { learnerAddress } from './company';
import { failure, retryUrl, type navigation } from './navigation';
import type { Props } from './usePage';

type Problem = { url: string; title: string };
type Account = { notice?: string; retry?: () => void; hosted?: boolean };

export function useLoadLimit(waiting: boolean, offline: boolean, fail: () => void) {
  const latest = useRef(fail);
  latest.current = fail;
  useEffect(() => {
    if (!waiting) {
      return;
    }
    if (offline) {
      latest.current();
      return;
    }
    const timeout = setTimeout(() => latest.current(), 20000);
    return () => clearTimeout(timeout);
  }, [waiting, offline]);
}

/** Opens the page again by itself once the phone is back online. */
function useBackOnline(offline: boolean, retry?: () => void) {
  const latest = useRef(retry);
  latest.current = retry;
  const last = useRef(offline);
  useEffect(() => {
    if (last.current && !offline) {
      latest.current?.();
    }
    last.current = offline;
  }, [offline]);
}

function waitingForPage(loading: boolean, props: Props, account?: Account) {
  return !account?.hosted && (loading || !!props.setup || !!props.recheck);
}

export function useRecovery(
  props: Props,
  guard: ReturnType<typeof navigation>,
  history: { current: boolean },
) {
  const { site, offline, setup, recheck } = props;
  const entry = props.entry ?? learnerAddress(site.address);
  const current = useRef(entry);
  const [source, setSource] = useState({ uri: entry });
  const [loading, setLoading] = useState(true);
  const failed = useRef(false);
  const [error, setProblem] = useState<Problem>();
  const [refreshing, setRefreshing] = useState(false);
  const [account, setAccount] = useState<Account>();
  const problem = setup?.failed ? { url: entry, title: failure(offline) } : error;
  function fail(url: string, code?: number) {
    failed.current = true;
    const target = retryUrl(url, current.current, guard, entry);
    setProblem({ url: target, title: failure(offline, code) });
    setRefreshing(false);
  }
  const waiting = waitingForPage(loading, props, account);
  const busy = !account?.notice && (waiting || refreshing);
  useLoadLimit(!problem && busy, offline, () => fail(current.current));
  function retry() {
    failed.current = false;
    history.current = false;
    current.current = setup || recheck ? entry : (problem?.url ?? entry);
    setup?.retry();
    setSource({ uri: current.current });
    setProblem(undefined);
    setAccount(undefined);
    setLoading(true);
  }
  useBackOnline(offline, problem && retry);
  const state = { current, source, loading: waiting, problem, refreshing, failed, offline };
  return { ...state, account, setAccount, setLoading, setRefreshing, fail, retry };
}
