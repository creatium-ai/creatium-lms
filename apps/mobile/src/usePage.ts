import { useEffect, useRef, useState } from 'react';
import { BackHandler } from 'react-native';
import type { WebView, WebViewNavigation } from 'react-native-webview';
import { navigation, back, failure, retryUrl, type Source } from './navigation';
import { type Site, pageCompany, pageName } from './company';
export type Props = {
  site: Site;
  offline: boolean;
  /** `page` says which company the loaded page belongs to. */
  save: (site: Site, page?: string | boolean, url?: string) => void;
  /** Opens the way to another LMS. */
  change?: () => void;
  /** Back to where the person came from. */
  leave?: () => void;
  /** Another page is over this one. */
  under?: boolean;
};
type Problem = { url: string; title: string };

function useHistory({ leave, under }: Pick<Props, 'leave' | 'under'>) {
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

export function usePage({ site, save, offline, leave, under }: Props) {
  const { view, history } = useHistory({ leave, under });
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
    const next = !site.name && name ? { address: site.address, name } : { address: site.address };
    save(next, pageCompany(site, url, title), url);
  }
  const state = { view, history, guard, current, source, setSource, loading, problem };
  return { ...state, ...screen, refreshing, setRefreshing, fail, retry, loaded, offline };
}
