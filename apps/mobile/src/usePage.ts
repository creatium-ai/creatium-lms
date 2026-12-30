import { useEffect, useRef, useState } from 'react';
import { BackHandler } from 'react-native';
import type { WebView, WebViewNavigation } from 'react-native-webview';
import { navigation, back, failure, retryUrl } from './navigation';
import { companyBase, type Site, pageName } from './company';
import { verification } from './verify';
export type Props = {
  site: Site;
  offline: boolean;
  entry?: string;
  setup?: { failed?: boolean; retry: () => void };
  recheck?: (match: boolean, slug?: string) => void;
  checkActive?: (slug?: string) => void;
  save: (site: Site, page?: boolean) => void;
  /** Opens the way to another LMS. */
  change?: () => void;
  /** Back to where the person came from. */
  leave?: () => void;
  /** Another page is over this one. */
  under?: boolean;
};
type Problem = { url: string; title: string };

export function useHistory({ leave, under }: Pick<Props, 'leave' | 'under'>) {
  const view = useRef<WebView<object>>(null);
  const history = useRef(false);
  const out = useRef(leave);
  out.current = leave;
  useEffect(() => {
    if (under) {
      return;
    }
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      const went = back(view.current !== null && history.current, () => view.current?.goBack());
      return went || back(!!out.current, () => out.current?.());
    });
    return () => listener.remove();
  }, [under]);
  return { view, history };
}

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

/** The page on the screen: its address and its title. */
function useShown(address: string) {
  const [shown, setShown] = useState(address);
  const [title, setTitle] = useState('');
  return { shown, setShown, title, setTitle };
}

function useRecovery(
  props: Props,
  guard: ReturnType<typeof navigation>,
  history: { current: boolean },
) {
  const { site, entry = site.address, offline, setup } = props;
  const current = useRef(entry);
  const [source, setSource] = useState({ uri: entry });
  const [loading, setLoading] = useState(true);
  const failed = useRef(false);
  const [error, setProblem] = useState<Problem>();
  const [refreshing, setRefreshing] = useState(false);
  const problem = setup?.failed ? { url: entry, title: failure(offline) } : error;
  function fail(url: string, code?: number) {
    failed.current = true;
    const target = retryUrl(url, current.current, guard, entry);
    setProblem({ url: target, title: failure(offline, code) });
    setRefreshing(false);
  }
  const waiting = loading || !!setup;
  useLoadLimit(!problem && (waiting || refreshing), offline && !props.recheck, () =>
    fail(current.current),
  );
  function retry() {
    failed.current = false;
    history.current = false;
    current.current = setup || props.recheck ? entry : (problem?.url ?? entry);
    setup?.retry();
    setSource({ uri: current.current });
    setProblem(undefined);
    setLoading(true);
  }
  const state = { current, source, loading: waiting, problem, refreshing, failed, offline };
  return { ...state, setLoading, setRefreshing, fail, retry };
}

// The saved page may already be usable while the account server is slow or offline.
function useRestore(waiting: boolean, offline: boolean) {
  const [released, release] = useState(false);
  useEffect(() => {
    if (!waiting || offline) {
      release(offline);
      return;
    }
    const timer = setTimeout(() => release(true), 8000);
    return () => clearTimeout(timer);
  }, [waiting, offline]);
  return waiting && !offline && !released;
}

function useActive(done: Props['checkActive'], unavailable: boolean, read: () => void) {
  const reading = !!done;
  useEffect(() => {
    if (!done) {
      return;
    }
    if (unavailable) {
      done();
      return;
    }
    read();
    const timeout = setTimeout(done, 5000);
    return () => clearTimeout(timeout);
  }, [reading, unavailable]);
}

function useCompanyCheck(
  props: Props,
  view: ReturnType<typeof useHistory>['view'],
  state: ReturnType<typeof useRecovery>,
) {
  const { site, checkActive, recheck, setup, offline } = props;
  const { current, loading, problem } = state;
  const [check] = useState(() => verification(site));
  const inject = (script: string) => view.current?.injectJavaScript(script);
  const covered = useRestore(!!recheck && !problem, offline);
  const active = covered || (loading && !problem) ? undefined : checkActive;
  useActive(active, offline || !!problem, () => check.read(current.current, inject));
  function verified(match: boolean, slug?: string) {
    if (recheck) {
      if (covered || match || slug) {
        recheck(match, slug);
      }
    } else if (!match) {
      state.fail(site.address);
    } else if (!state.failed.current) {
      props.save(site, true);
    }
  }
  function start(url: string) {
    if (!offline && (loading || covered)) {
      check.start(url, inject, verified);
    }
  }
  function answer(url: string) {
    if (active) {
      return check.answer(url, current.current, (_, slug) => active(slug));
    }
    return !!(setup || recheck) && check.answer(url, current.current, verified);
  }
  return { start, answer, covered };
}

export function usePage(props: Props) {
  const { site, save, setup, recheck } = props;
  const { view, history } = useHistory(props);
  const [guard] = useState(() => navigation(site.address));
  const state = useRecovery(props, guard, history);
  const { start, answer, covered } = useCompanyCheck(props, view, state);
  const screen = useShown(site.address);
  function loaded({ url, title }: WebViewNavigation) {
    if (state.failed.current || !guard.trusted(url)) {
      return;
    }
    state.current.current = url;
    screen.setShown(url);
    screen.setTitle(title);
    state.setLoading(false);
    state.setRefreshing(false);
    if (recheck || (setup && companyBase(site.address))) {
      start(url);
      return;
    }
    const name = pageName(site, url, title);
    save(!site.name && name ? { ...site, name } : site, true);
  }
  const loading = recheck ? covered : state.loading;
  return { ...state, ...screen, loading, view, history, guard, loaded, answer };
}
