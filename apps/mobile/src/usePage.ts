import { useEffect, useRef, useState } from 'react';
import { BackHandler } from 'react-native';
import type { WebView, WebViewNavigation } from 'react-native-webview';
import { useNetworkState } from 'expo-network';
import { navigation, back, failure, retryUrl, type Source } from './navigation';
import { type Site, pageName } from './company';
import type { recovery } from './home';
export type Props = {
  site: Site;
  save: (site: Site, opened?: boolean) => void;
  reset?: ReturnType<typeof recovery>;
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

export function usePage({ site, save }: Props) {
  const { view, history } = useHistory();
  const [guard] = useState(() => navigation(site.address));
  const current = useRef(site.address);
  const [source, setSource] = useState<Source>({ uri: site.address });
  const [loading, setLoading] = useState(true);
  const failed = useRef(false);
  const [problem, setProblem] = useState<Problem>();
  const [refreshing, setRefreshing] = useState(false);
  const network = useNetworkState();
  const offline = network.isConnected === false || network.isInternetReachable === false;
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
    setLoading(false);
    setRefreshing(false);
    const name = pageName(site, url, title);
    save(!site.name && name ? { address: site.address, name } : { address: site.address }, true);
  }
  const state = { view, history, guard, current, source, setSource, loading, problem };
  return { ...state, refreshing, setRefreshing, fail, retry, loaded, offline };
}
