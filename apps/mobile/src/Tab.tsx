import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView, type WebViewProps } from 'react-native-webview';
import { back, failure, type Route } from './navigation';
import { useHistory, useLoadLimit } from './usePage';
import { tabNavigation } from './tabNavigation';
import { browser, pageActions, settings } from './webView';
import { visibility } from './visibility';
import { CloseButton } from './CloseButton';
import { StatusScreen } from './Screens';
import { styles as s } from './tokens';

type Props = {
  address: string;
  token: string;
  offline: boolean;
  under?: boolean;
  close: () => void;
  openTab: (token: string) => void;
};

function useTab(props: Props) {
  const { address, close, under, offline } = props;
  const { view, history } = useHistory({ leave: close, under });
  const [guard] = useState(() => tabNavigation(address, props.token));
  const [waiting, setWaiting] = useState(true);
  const [failed, setFailed] = useState(false);
  const fail = () => setFailed(true);
  useLoadLimit(waiting && !failed, offline, fail);
  function allow(route: Route, url: string) {
    if (route === 'browser') {
      browser(url);
      if (waiting) {
        close();
      }
    }
    return route === 'inside';
  }
  function goBack() {
    if (!back(!failed && history.current, () => view.current?.goBack())) {
      close();
    }
  }
  return { view, history, guard, allow, setWaiting, fail, failed, goBack };
}

function events(tab: ReturnType<typeof useTab>, props: Props): WebViewProps {
  const { view, history, guard, allow, fail } = tab;
  return {
    onShouldStartLoadWithRequest: ({ url, isTopFrame, mainDocumentURL }) =>
      allow(guard.route(url, isTopFrame, mainDocumentURL), url),
    onOpenWindow: ({ nativeEvent }) => props.openTab(nativeEvent.targetUrl),
    onNavigationStateChange: ({ canGoBack }) => {
      history.current = canGoBack;
    },
    onLoadStart: ({ nativeEvent: { url } }) => {
      if (!allow(guard.started(url), url)) {
        view.current?.stopLoading();
      }
    },
    onLoad: ({ nativeEvent: { url } }) => {
      view.current?.injectJavaScript(pageActions(props.address));
      tab.setWaiting(false);
      if (guard.signedIn(url)) {
        props.close();
      }
    },
    onError: (event) => {
      event.preventDefault();
      fail();
    },
    onHttpError: fail,
    onContentProcessDidTerminate: fail,
    onRenderProcessGone: fail,
  };
}

export function Tab(props: Props) {
  const tab = useTab(props);
  return (
    <View style={s.cover} accessibilityViewIsModal {...visibility(props.under)}>
      <SafeAreaView style={s.home}>
        <Pressable accessibilityRole="button" style={s.tabBack} onPress={tab.goBack}>
          <Text style={s.copy}>Back</Text>
        </Pressable>
        {tab.failed ? (
          <View style={s.fill}>
            <StatusScreen title={failure(props.offline)} />
          </View>
        ) : (
          <WebView<object>
            {...settings}
            {...events(tab, props)}
            ref={tab.view}
            source={{ uri: props.token, baseUrl: tab.guard.origin }}
          />
        )}
      </SafeAreaView>
      <CloseButton onPress={props.close} />
    </View>
  );
}
