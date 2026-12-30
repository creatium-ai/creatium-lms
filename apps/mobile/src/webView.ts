import { Alert, Linking } from 'react-native';
import type { WebViewProps } from 'react-native-webview';
import { destination } from './navigation';

// The default whitelist sends unmatched schemes straight to Linking.
// Route every request through our policy, including non-web schemes.
export const settings: WebViewProps = {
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
  mediaCapturePermissionGrantType: 'prompt',
  automaticallyAdjustContentInsets: false,
  contentInsetAdjustmentBehavior: 'never',
};

export function browser(url: string) {
  if (destination('', url) === 'browser') {
    void Linking.openURL(url).catch(() => Alert.alert('This link could not be opened.'));
  }
}
