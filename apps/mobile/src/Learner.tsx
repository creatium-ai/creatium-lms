import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import { useState, type ReactElement, type ReactNode } from 'react';
import { Alert, Linking, Platform, RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView, type WebViewProps } from 'react-native-webview';
import { openingIcon } from './company';
import { destination, failure, nextSource, signInTab } from './navigation';
import { usePage, type Props } from './usePage';
import { styles as s } from './tokens';
import { StatusScreen } from './Screens';
import { CloseButton } from './CloseButton';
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
type OpenTab = (url: string) => void;

function links(page: Page, openTab?: OpenTab): WebViewProps {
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
      if (destination(guard.origin, targetUrl) !== 'inside') {
        browser(targetUrl);
      } else if (openTab && signInTab(targetUrl)) {
        openTab(targetUrl);
      } else {
        page.setSource((last) => nextSource(last, targetUrl));
      }
    },
  };
}

function events(page: Page, openTab?: OpenTab): WebViewProps {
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

type LmsProps = Props & { openTab?: OpenTab; corner?: (page: Page) => ReactNode };

function LmsPage({ openTab, corner, ...props }: LmsProps) {
  const page = usePage(props);
  const { site, change, leave } = props;
  const [top, setTop] = useState(true);
  const { problem, guard } = page;
  if (problem) {
    const title = page.offline ? failure(true) : problem.title;
    return <StatusScreen title={title} retry={page.retry} leave={leave} change={change} />;
  }
  return (
    <>
      <SafeAreaView style={s.home}>
        <Refresh page={page} top={top}>
          <WebView<object>
            {...settings}
            {...events(page, openTab)}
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
      {top && corner?.(page)}
      {page.loading && (
        <StatusScreen icon={openingIcon(site)} title={site.name || new URL(site.address).host} />
      )}
    </>
  );
}

function sameSite(one: string, other: string) {
  return new URL(one).origin === new URL(other).origin;
}

/** A sign-in beside the page that asked for it. It closes by itself once the person is in. */
function SignInTab({ url, offline, close }: { url: string; offline: boolean; close: () => void }) {
  return (
    <View style={s.cover} accessibilityViewIsModal>
      <LmsPage
        site={{ address: url }}
        offline={offline}
        leave={close}
        save={(_site, _page, shown = '') => {
          if (shown && !signInTab(shown) && sameSite(shown, url)) {
            close();
          }
        }}
      />
      <CloseButton onPress={close} />
    </View>
  );
}

export function Learner(props: Props) {
  const [tab, setTab] = useState<string>();
  const { site, change, offline } = props;
  function corner(page: Page) {
    const place = switchPlace(page.shown, site.address, page.title);
    return place && change && <SwitchButton onPress={change} beside={place === 'beside'} />;
  }
  return (
    <>
      <LmsPage {...props} under={props.under || !!tab} openTab={setTab} corner={corner} />
      {tab && <SignInTab url={tab} offline={offline} close={() => setTab(undefined)} />}
    </>
  );
}
