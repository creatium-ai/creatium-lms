import { useEffect, useRef, useState } from 'react';
import { BackHandler } from 'react-native';
import type { WebView, WebViewNavigation } from 'react-native-webview';
import { navigation, back, failure, retryUrl, type Source } from './navigation';
import { type Site, pageName } from './company';
export type Props = {
  site: Site;
  offline: boolean;
  save: (site: Site, page?: boolean) => void;
  /** Opens the way to another LMS. */
  change: () => void;
};
type Problem = { url: string; title: string };

function useHistory() {
  const view = useRef<WebView<object>>(null);
  const history = useRef(false);
  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', () =>
      back(view.current !== null && history.current, () => view.current?.goBack()),
    );
    return () => listener.remove();
  }, []);
  return { view, history };
}

function useLoadLimit(waiting: boolean, offline: boolean, fail: () => void) {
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

export function usePage({ site, save, offline }: Props) {
  const { view, history } = useHistory();
  const [guard] = useState(() => navigation(site.address));
  const current = useRef(site.address);
  const [source, setSource] = useState<Source>({ uri: site.address });
  const [loading, setLoading] = useState(true);
  const failed = useRef(false);
  const [problem, setProblem] = useState<Problem>();
  const [refreshing, setRefreshing] = useState(false);
  const screen = useShown(site.address);
  function fail(url: string, code?: number) {
    failed.current = true;
    const target = retryUrl(url, current.current, guard, site.address);
    setProblem({ url: target, title: failure(offline, code) });
    setRefreshing(false);
  }
  useLoadLimit(!problem && (loading || refreshing), offline, () => fail(current.current));
  function retry() {
    failed.current = false;
    history.current = false;
    current.current = retryUrl(problem?.url ?? '', current.current, guard, site.address);
    setSource({ uri: current.current });
    setProblem(undefined);
    setLoading(true);
  }
  function loaded({ url, title }: WebViewNavigation) {
    if (failed.current || !guard.trusted(url)) {
      return;
    }
    screen.setShown(url);
    screen.setTitle(title);
    setLoading(false);
    setRefreshing(false);
    const name = pageName(site, url, title);
    save(!site.name && name ? { address: site.address, name } : { address: site.address }, true);
  }
  const state = { view, history, guard, current, source, setSource, loading, problem };
  return { ...state, ...screen, refreshing, setRefreshing, fail, retry, loaded, offline };
}
