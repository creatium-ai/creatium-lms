import { Alert, Linking, Platform } from 'react-native';
import type { WebViewProps } from 'react-native-webview';
import { learnerAddress } from './company';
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

// Stop the export before the web handler creates a blob URL that Android cannot save.
const download = `
  document.addEventListener('click', event => {
    const button = event.target.closest('button');
    const status = button?.nextElementSibling;
    if (!status?.matches('[role="status"][aria-label="Download"]')) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    status.textContent = 'This download is not available in the app. Open it in your browser.';
  }, true);
`;

// The learner and admin menus can mount after load. Set the return address at submission.
export function pageActions(address: string) {
  const { origin, pathname } = new URL(learnerAddress(address));
  return `
    if (location.origin === ${JSON.stringify(origin)}) {
      document.addEventListener('formdata', event => {
        const form = event.target;
        if (form.method === 'post' && form.action === location.origin + '/auth/sign-out') {
          event.formData.set('returnTo', ${JSON.stringify(pathname)});
        }
      }, true);
      ${Platform.OS === 'android' ? download : ''}
    }
    true;
  `;
}

export function browser(url: string) {
  if (destination('', url) === 'browser') {
    void Linking.openURL(url).catch(() => Alert.alert('This link could not be opened.'));
  }
}
