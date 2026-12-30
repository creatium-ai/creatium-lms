import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import { useState, type ReactElement, type ReactNode } from 'react';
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
import { browser, settings } from './webView';
import { SwitchButton } from './SwitchButton';
import { visibility } from './visibility';
import { switchPlace } from './switch';

type Page = ReturnType<typeof usePage>;
type OpenTab = (url: string) => void;

function links(page: Page, openTab: OpenTab): WebViewProps {
  const { guard } = page;
  return {
    onShouldStartLoadWithRequest: ({ url, isTopFrame, mainDocumentURL }) => {
      if (isTopFrame && page.answer(url)) {
        return false;
      }
      const route = guard.visit(url, isTopFrame, Date.now(), mainDocumentURL);
      if (route === 'browser') {
        browser(url);
      }
      return route === 'inside';
    },
    onOpenWindow: ({ nativeEvent: { targetUrl } }) => openTab(targetUrl),
  };
}

function events(page: Page, openTab: OpenTab): WebViewProps {
  const { guard, current, view, history, fail } = page;
  return {
    ...links(page, openTab),
    onNavigationStateChange: ({ canGoBack, url }) => {
      history.current = canGoBack;
      page.setShown(url);
    },
    onLoadStart: ({ nativeEvent: { url } }) => {
      // Also check history changes and native loads of the initial source.
      const route = guard.started(url);
      if (route !== 'inside') {
        view.current?.stopLoading();
        if (route === 'browser') {
          browser(url);
        }
        return;
      }
      page.checkReturn(url);
      current.current = url;
    },
    onLoad: ({ nativeEvent }) => page.loaded(nativeEvent),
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

type LmsProps = Props & { openTab: OpenTab; corner?: (page: Page) => ReactNode };

function LmsPage({ openTab, corner, ...props }: LmsProps) {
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
        <Content page={page} openTab={openTab} corner={corner} />
      </View>
      {page.loading && (
        <StatusScreen
          color={props.recheck ? site.color : undefined}
          icon={openingIcon(site)}
          title={site.name || new URL(site.address).host}
        />
      )}
    </>
  );
}

type ContentProps = Pick<LmsProps, 'openTab' | 'corner'> & { page: Page };

function Content({ page, openTab, corner }: ContentProps) {
  const [top, setTop] = useState(true);
  return (
    <>
      <SafeAreaView style={s.home}>
        <Refresh page={page} top={top}>
          <WebView<object>
            {...settings}
            {...events(page, openTab)}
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
      {top && corner?.(page)}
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
  const { site, change, offline } = props;
  const under = props.under || tabs.length > 0;
  function corner(page: Page) {
    const place = switchPlace(page.shown, site.address, page.title);
    return place && change && <SwitchButton onPress={change} beside={place === 'beside'} />;
  }
  return (
    <>
      <View style={s.fill} {...visibility(under)}>
        <LmsPage {...props} under={under} openTab={openTab} corner={corner} />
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
