import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import { useState, type ReactElement } from 'react';
import { Platform, RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView, type WebViewProps } from 'react-native-webview';
import { openingIcon } from './company';
import { failure } from './navigation';
import { usePage, type Props } from './usePage';
import { styles as s } from './tokens';
import { StatusScreen } from './Screens';
import { Tab } from './Tab';
import { windowToken } from './tabNavigation';
import { browser, pageActions, settings } from './webView';
import { SwitchButton } from './SwitchButton';
import { visibility } from './visibility';

const inside = 'inside';
type Page = ReturnType<typeof usePage>;
type OpenTab = (url: string) => void;

function links(page: Page, openTab: OpenTab): WebViewProps {
  const { guard } = page;
  return {
    onShouldStartLoadWithRequest: ({ url, isTopFrame, mainDocumentURL }) => {
      if (isTopFrame && (page.headerAnswer(url) || page.answer(url))) {
        return false;
      }
      const route = guard.visit(url, isTopFrame, Date.now(), mainDocumentURL);
      if (isTopFrame && route === inside) {
        if (page.alerts?.intercept(url, mainDocumentURL)) {
          return false;
        }
        page.checkReturn(url);
      }
      if (route === 'browser') {
        browser(url);
      }
      return route === inside;
    },
    onOpenWindow: ({ nativeEvent: { targetUrl } }) => openTab(targetUrl),
  };
}

function events(page: Page, openTab: OpenTab, address: string): WebViewProps {
  const { guard, current, view, history, fail } = page;
  return {
    ...links(page, openTab),
    onMessage: page.alerts && (({ nativeEvent }) => page.alerts?.answer(nativeEvent)),
    onNavigationStateChange: ({ canGoBack }) => {
      history.current = canGoBack;
    },
    onLoadStart: ({ nativeEvent }) => {
      page.alerts?.pause();
      const { url, loading } = nativeEvent;
      // Also check history changes and native loads of the initial source.
      const route = guard.started(url);
      if (route !== inside) {
        view.current?.stopLoading();
        if (route === 'browser') {
          browser(url);
        }
        return;
      }
      // Android reports in-page history changes as starts with no load to finish.
      page.setShown(Platform.OS === 'android' && loading === false ? nativeEvent : undefined);
      page.checkReturn(url);
      current.current = url;
    },
    onLoad: ({ nativeEvent }) => {
      view.current?.injectJavaScript(pageActions(address));
      page.loaded(nativeEvent);
    },
    onError: (event) => {
      event.preventDefault();
      fail(event.nativeEvent.url, event.nativeEvent.code);
    },
    onHttpError: ({ nativeEvent }) => fail(nativeEvent.url),
    onContentProcessDidTerminate: () => fail(current.current),
    onRenderProcessGone: () => fail(current.current),
  };
}

function Refresh({ page, children, top }: { page: Page; children: ReactElement; top: boolean }) {
  if (Platform.OS !== 'android') {
    return children;
  }
  function refresh() {
    page.setRefreshing(true);
    page.view.current?.reload();
  }
  const control = <RefreshControl enabled={top} refreshing={page.refreshing} onRefresh={refresh} />;
  return (
    <ScrollView contentContainerStyle={s.fill} refreshControl={control}>
      {children}
    </ScrollView>
  );
}

type LmsProps = Props & { openTab: OpenTab };

function LmsPage({ openTab, ...props }: LmsProps) {
  const page = usePage(props);
  const { site, change, leave } = props;
  const { problem } = page;
  if (problem) {
    const title = page.offline ? failure(true) : problem.title;
    return <StatusScreen title={title} retry={page.retry} leave={leave} change={change} />;
  }
  return (
    <>
      <View style={s.fill} {...visibility(page.loading)}>
        <Content page={page} openTab={openTab} change={change} site={site} />
      </View>
      {page.loading &&
        (page.account?.notice ? (
          <StatusScreen
            title={page.account.notice}
            retry={page.account.retry}
            signOut={page.changeAccount}
            leave={leave}
          />
        ) : (
          <StatusScreen
            color={props.recheck ? site.color : undefined}
            icon={openingIcon(site)}
            title={site.name || new URL(site.address).host}
          />
        ))}
    </>
  );
}

type ContentProps = Pick<LmsProps, 'openTab' | 'change' | 'site'> & { page: Page };

function homeStyle(position: Page['position'], color?: string) {
  const backgroundColor = position?.color ?? (position?.row && color);
  return backgroundColor ? [s.home, { backgroundColor }] : s.home;
}

function Content({ page, openTab, change, site }: ContentProps) {
  const [top, setTop] = useState(true);
  const { position } = page;
  return (
    <>
      <SafeAreaView style={homeStyle(position, site.color)}>
        {position?.row && <View style={s.switchRow} />}
        <Refresh page={page} top={top}>
          <WebView<object>
            {...settings}
            {...events(page, openTab, site.address)}
            ref={page.view}
            // The native permission checks compare the top page with this fixed LMS origin.
            source={{ ...page.source, baseUrl: page.guard.origin }}
            pullToRefreshEnabled
            onLoadProgress={({ nativeEvent: { canGoBack } }) => {
              page.history.current = canGoBack;
            }}
            onScroll={({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) =>
              setTop(nativeEvent.contentOffset.y <= 0)
            }
          />
        </Refresh>
      </SafeAreaView>
      {position && change && (top || position.row) && (
        <SwitchButton onPress={change} right={position.right} />
      )}
    </>
  );
}

export function Learner(props: Props) {
  const [tabs, setTabs] = useState<string[]>([]);
  function openTab(key: string) {
    if (windowToken(key)) {
      setTabs((stack) => [...stack, key]);
    }
  }
  const close = (key: string) => setTabs((stack) => stack.filter((id) => id !== key));
  const { site, offline } = props;
  const under = props.under || tabs.length > 0;
  return (
    <>
      <View style={s.fill} {...visibility(under)}>
        <LmsPage {...props} under={under} openTab={openTab} />
      </View>
      {tabs.map((token, index) => (
        <Tab
          key={token}
          token={token}
          address={site.address}
          offline={offline}
          under={props.under || index < tabs.length - 1}
          openTab={openTab}
          close={() => close(token)}
        />
      ))}
    </>
  );
}
