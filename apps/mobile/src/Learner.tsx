import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import { useState, type ReactElement } from 'react';
import { Alert, Linking, Platform, RefreshControl, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView, type WebViewProps } from 'react-native-webview';
import { openingIcon } from './company';
import { destination, failure, nextSource } from './navigation';
import { usePage, type Props } from './usePage';
import { styles as s } from './tokens';
import { StatusScreen } from './Screens';
import { SwitchButton } from './SwitchButton';
import { switchPlace } from './switch';

// The default whitelist sends unmatched schemes straight to Linking.
// Route every request through our policy, including non-web schemes.
const settings: WebViewProps = {
  originWhitelist: ['*'],
  allowFileAccess: false,
  allowFileAccessFromFileURLs: false,
  allowUniversalAccessFromFileURLs: false,
  mixedContentMode: 'never',
  thirdPartyCookiesEnabled: false,
  sharedCookiesEnabled: false,
  geolocationEnabled: false,
  javaScriptCanOpenWindowsAutomatically: false,
  allowsInlineMediaPlayback: true,
  allowsFullscreenVideo: true,
  allowsBackForwardNavigationGestures: true,
  pullToRefreshEnabled: true,
  automaticallyAdjustContentInsets: false,
  contentInsetAdjustmentBehavior: 'never',
};

function browser(url: string) {
  if (destination('', url) === 'browser') {
    void Linking.openURL(url).catch(() => Alert.alert('This link could not be opened.'));
  }
}

type Page = ReturnType<typeof usePage>;

function links(page: Page): WebViewProps {
  const { guard } = page;
  return {
    onShouldStartLoadWithRequest: ({ url, isTopFrame, mainDocumentURL }) => {
      const route = guard.visit(url, isTopFrame, Date.now(), mainDocumentURL);
      if (route === 'browser') {
        browser(url);
      }
      return route === 'inside';
    },
    onOpenWindow: ({ nativeEvent: { targetUrl } }) => {
      if (destination(guard.origin, targetUrl) === 'inside') {
        page.setSource((last) => nextSource(last, targetUrl));
      } else {
        browser(targetUrl);
      }
    },
  };
}

function events(page: Page): WebViewProps {
  const { guard, current, view, history, fail } = page;
  return {
    ...links(page),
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

export function Learner(props: Props) {
  const page = usePage(props);
  const { site } = props;
  const [top, setTop] = useState(true);
  const { problem, guard } = page;
  const place = switchPlace(page.shown, site.address, page.title);
  if (problem) {
    const title = page.offline ? failure(true) : problem.title;
    return <StatusScreen title={title} retry={page.retry} change={props.change} />;
  }
  return (
    <>
      <SafeAreaView style={s.home}>
        <Refresh page={page} top={top}>
          <WebView<object>
            {...settings}
            {...events(page)}
            ref={page.view}
            // The native permission checks compare the top page with this fixed LMS origin.
            source={{ ...page.source, baseUrl: guard.origin }}
            mediaCapturePermissionGrantType="prompt"
            onLoadProgress={({ nativeEvent: { canGoBack } }) => {
              page.history.current = canGoBack;
            }}
            onScroll={({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) =>
              setTop(nativeEvent.contentOffset.y <= 0)
            }
          />
        </Refresh>
      </SafeAreaView>
      {top && place && <SwitchButton onPress={props.change} beside={place === 'beside'} />}
      {page.loading && (
        <StatusScreen icon={openingIcon(site)} title={site.name || new URL(site.address).host} />
      )}
    </>
  );
}
