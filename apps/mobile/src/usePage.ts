import { useEffect, useRef, useState } from 'react';
import { BackHandler, Dimensions } from 'react-native';
import type { WebView, WebViewNavigation } from 'react-native-webview';
import { navigation, back } from './navigation';
import { companyBase, type Site, pageName } from './company';
import { signOut, verification } from './verify';
import { headerCheck, switchPlace, type Position } from './switch';
import { useRecovery } from './useRecovery';
export { useLoadLimit } from './useRecovery';
export type Props = {
  site: Site;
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
  return { show, setShown, position, headerAnswer: header.headerAnswer };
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
  function verified(match: boolean, slug?: string, notice?: string) {
    if (state.failed.current) {
      return;
    }
    if (notice && (!slug || !recheck)) {
      state.setAccount({ notice });
    } else if (recheck) {
      recheck(match, slug);
    } else if (!match) {
      state.fail(site.address);
    } else {
      props.save(site, true);
    }
  }
  function start(url: string) {
    if (!offline) {
      check.start(url, inject, verified);
    }
  }
  function answer(url: string) {
    if (active) {
      return check.answer(url, current.current, (_, slug) => active(slug));
    }
    return !!(setup || recheck) && check.answer(url, current.current, verified);
  }
  return { start, answer, returning: check.returning };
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
    view.current?.injectJavaScript(signOut(site));
  };
}

export function usePage(props: Props) {
  const { site, save, setup, recheck } = props;
  const { view, history } = useHistory(props);
  const [guard] = useState(() => navigation(site.address));
  const state = useRecovery(props, guard, history);
  const { start, answer, returning } = useCompanyCheck(props, view, state);
  const screen = useShown(props, state, view);
  const changeAccount = useAnotherAccount(props, view, state);
  const checking = recheck || (setup && companyBase(site.address));
  function checkReturn(url: string) {
    if (state.account?.hosted) {
      state.setAccount({});
    }
    if (!recheck && returning(url)) {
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
    if (checking || checkReturn(url)) {
      start(url);
      return;
    }
    const name = pageName(site, url, title);
    save(!site.name && name ? { ...site, name } : site, true);
  }
  return { ...state, ...screen, view, history, guard, loaded, answer, checkReturn, changeAccount };
}
