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
  useLoadLimit(!problem && (waiting || refreshing), offline, () => fail(current.current));
  function retry() {
    failed.current = false;
    history.current = false;
    current.current = setup ? entry : (problem?.url ?? entry);
    setup?.retry();
    setSource({ uri: current.current });
    setProblem(undefined);
    setLoading(true);
  }
  const state = { current, source, loading: waiting, problem, refreshing, failed, offline };
  return { ...state, setLoading, setRefreshing, fail, retry };
}

function useCompanyCheck(
  props: Props,
  view: ReturnType<typeof useHistory>['view'],
  { current, loading }: ReturnType<typeof useRecovery>,
) {
  const { site, checkActive } = props;
  const [check] = useState(() => verification(site));
  const inject = (script: string) => view.current?.injectJavaScript(script);
  const reading = !!checkActive;
  useEffect(() => {
    if (!checkActive) {
      return;
    }
    if (!view.current || props.offline) {
      checkActive();
      return;
    }
    if (!loading) {
      check.read(current.current, inject);
    }
    const timeout = setTimeout(checkActive, 5000);
    return () => clearTimeout(timeout);
  }, [reading, loading]);
  return { check, inject };
}

export function usePage(props: Props) {
  const { site, save, setup, checkActive, recheck } = props;
  const { view, history } = useHistory(props);
  const [guard] = useState(() => navigation(site.address));
  const state = useRecovery(props, guard, history);
  const { check, inject } = useCompanyCheck(props, view, state);
  const screen = useShown(site.address);
  function verified(match: boolean) {
    if (!match) {
      state.fail(site.address);
    } else if (!state.failed.current) {
      save(site, true);
    }
  }
  function loaded({ url, title }: WebViewNavigation) {
    if (state.failed.current || !guard.trusted(url)) {
      return;
    }
    state.current.current = url;
    screen.setShown(url);
    screen.setTitle(title);
    state.setLoading(false);
    state.setRefreshing(false);
    if ((setup || recheck) && companyBase(site.address)) {
      check.start(url, inject, recheck ?? verified);
      return;
    }
    const name = pageName(site, url, title);
    save(!site.name && name ? { ...site, name } : site, true);
  }
  function answer(url: string) {
    if (checkActive) {
      return check.answer(url, state.current.current, (_, slug) => checkActive(slug));
    }
    return !!(setup || recheck) && check.answer(url, state.current.current, recheck ?? verified);
  }
  return { ...state, ...screen, view, history, guard, loaded, answer };
}
