import { useEffect, useRef, useState } from 'react';
import { BackHandler, Dimensions } from 'react-native';
import type { WebView, WebViewNavigation } from 'react-native-webview';
import { navigation, back } from './navigation';
import { type Site, pageName } from './company';
import { signOut, verification } from './verify';
import { headerCheck, switchPlace, type Position } from './switch';
import { usePageAlerts } from './useAlerts';
import type { Alerts } from './alerts';
import { useRecovery } from './useRecovery';
export { useLoadLimit } from './useRecovery';
export type Props = {
  site: Site;
  alerts?: Alerts;
  previous?: Site;
  offline: boolean;
  entry?: string;
  setup?: { failed?: boolean; retry: () => void };
  onSignIn?: (address: string) => void;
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

type PageView = ReturnType<typeof useHistory>['view'];

/** Wait for a completed load, including a reload of the same address. */
function useShown(props: Props, state: ReturnType<typeof useRecovery>, view: PageView) {
  const [page, setPage] = useState<WebViewNavigation>();
  const [header] = useState(() => headerCheck(() => Dimensions.get('window').width));
  const [spot, setSpot] = useState<Position>();
  const ready = props.change && !state.loading && page;
  const alerts = usePageAlerts(props, view, state.problem || state.loading ? undefined : page);
  const place = ready && switchPlace(ready.url, props.site.address, ready.title);
  const home = place === 'beside' ? page : undefined;
  useEffect(() => {
    if (home) {
      return header.watch(home.url, (script) => view.current?.injectJavaScript(script), setSpot);
    }
  }, [home]);
  function show(next: WebViewNavigation) {
    state.current.current = next.url;
    state.setLoading(false);
    state.setRefreshing(false);
    setShown(next);
  }
  function setShown(next?: WebViewNavigation) {
    setPage(next);
    setSpot(undefined);
  }
  const position = place === 'corner' ? {} : home && spot;
  return { show, setShown, position, alerts, headerAnswer: header.headerAnswer };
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

function useCompanyCheck(props: Props, view: PageView, state: ReturnType<typeof useRecovery>) {
  const { site, checkActive, recheck, setup, offline } = props;
  const { current, loading, problem } = state;
  const [check] = useState(() => verification(site, props.previous));
  const inject = (script: string) => view.current?.injectJavaScript(script);
  const active = loading && !problem ? undefined : checkActive;
  useActive(active, offline || !!problem, () => check.read(current.current, inject));
  const candidate = useRef(site);
  function retry() {
    state.setAccount(undefined);
    view.current?.reload();
  }
  function verified(match: boolean, slug?: string, notice?: string, again?: boolean) {
    if (state.failed.current) {
      return;
    }
    if (notice && (!slug || !recheck)) {
      state.setAccount({ notice, retry: again ? retry : undefined });
    } else if (recheck) {
      recheck(match, slug);
    } else if (!match) {
      state.fail(site.address);
    } else {
      props.save(candidate.current, true);
    }
  }
  function start(url: string, next: Site) {
    if (!offline) {
      candidate.current = next;
      check.start(url, inject, verified, !setup);
    }
  }
  function answer(url: string) {
    const done = active ? (_match: boolean, slug?: string) => active(slug) : verified;
    return !!(active || setup || recheck) && check.answer(url, current.current, done);
  }
  return { start, answer, checking: setup || recheck, returning: check.returning };
}

function logoutPage(url: string, origin: string) {
  const page = new URL(url);
  return page.origin !== origin || page.pathname.includes('/protocol/openid-connect/logout');
}

function useAnotherAccount(props: Props, view: PageView, state: ReturnType<typeof useRecovery>) {
  const { previous, site, onSignIn } = props;
  return () => {
    if (previous && new URL(previous.address).origin === new URL(site.address).origin) {
      onSignIn?.(previous.address);
    }
    state.setAccount({});
    const submit = () => view.current?.injectJavaScript(signOut(site));
    const done = props.alerts?.leave();
    if (done) {
      void done.then(submit);
    } else {
      submit();
    }
  };
}

export function usePage(props: Props) {
  const { site, save, recheck } = props;
  const { view, history } = useHistory(props);
  const [guard] = useState(() => navigation(site.address));
  const state = useRecovery(props, guard, history);
  const { start, answer, checking, returning } = useCompanyCheck(props, view, state);
  const screen = useShown(props, state, view);
  const changeAccount = useAnotherAccount(props, view, state);
  function checkReturn(url: string) {
    if (state.account?.hosted) {
      state.setAccount({});
    }
    const switching = props.alerts && url.startsWith(guard.origin + '/account/lms/open?');
    if (!recheck && (switching || returning(url))) {
      props.onSignIn?.(site.address);
      return true;
    }
    return false;
  }
  function loaded(page: WebViewNavigation) {
    const { url, title } = page;
    if (state.failed.current || !guard.trusted(url)) {
      return;
    }
    screen.show(page);
    if (state.account && logoutPage(url, guard.origin)) {
      state.setAccount({ hosted: true });
      return;
    }
    state.setAccount(undefined);
    const name = !site.name && pageName(site, url, title);
    if (checking || checkReturn(url)) {
      start(url, name ? { ...site, name } : site);
    } else if (name) {
      save({ ...site, name });
    }
  }
  return { ...state, ...screen, view, history, guard, loaded, answer, checkReturn, changeAccount };
}
