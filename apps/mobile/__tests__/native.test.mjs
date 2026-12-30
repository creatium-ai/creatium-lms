import { URL } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import native from '../native.cjs';

function source(path) {
  return readFileSync(
    new URL('../node_modules/react-native-webview/' + path, import.meta.url),
    'utf8',
  );
}

function android() {
  const files = {};
  native.android(
    (name) => source('android/src/main/java/com/reactnativecommunity/webview/' + name),
    (name, code) => {
      files[name] = code;
    },
  );
  return files;
}

test('Android prebuild keeps frames, checks form navigation and gates capture', () => {
  const files = android();
  const client = files['RNCWebViewClient.java'];
  assert.match(client, /shouldInterceptRequest/);
  assert.match(client, /if \(!request.isForMainFrame\(\)\)/);
  assert.match(client, /putBoolean\("isTopFrame", true\)/);
  assert.doesNotMatch(client, /defaulting to allow loading/);
  const chrome = files['RNCWebChromeClient.java'];
  assert.match(chrome, /page.startsWith\(home/);
  assert.match(chrome, /AlertDialog.Builder/);
  assert.match(chrome, /request.deny\(\)/);
  assert.match(chrome, /requestPermissions\(requestedAndroidPermissions\)/);
  assert.match(files['RNCWebView.java'], /if \(!messagingEnabled\) return/);
});

test('only a main frame POST passes its source page to the sign-in guard', () => {
  const client = android()['RNCWebViewClient.java'];
  assert.match(client, /"POST".equals\(request.getMethod\(\)\)/);
  assert.match(
    client,
    /public boolean shouldOverrideUrlLoading\(WebView view, String url\) \{\s+return checkNavigation/,
  );
  assert.match(client, /event.putDouble\("lockIdentifier", lockIdentifier\);/);
  assert.match(client, /putString\("mainDocumentURL",/);
  const impl = native.apple(source('apple/RNCWebViewImpl.m'));
  assert.match(impl, /navigationAction.sourceFrame.isMainFrame/);
  assert.match(impl, /request.HTTPMethod isEqualToString:@"POST"/);
  assert.match(impl, /navigationAction.sourceFrame.request.URL/);
});

test('Android skips the synthetic finish on failure so the first error stays recoverable', () => {
  assert.doesNotMatch(android()['RNCWebViewClient.java'], /emitFinishEvent\(webView, failingUrl\)/);
});

test('Android checks the full LMS origin before the built-in cookie download', () => {
  const manager = android()['RNCWebViewManagerImpl.kt'];
  const listener = manager.slice(manager.indexOf('webView.setDownloadListener'));
  assert.match(listener, /webView.lmsOrigin \?: return@DownloadListener/);
  assert.match(
    listener,
    /!url.startsWith\("\$home\/"\)[\s\S]*return@DownloadListener[\s\S]*DownloadManager.Request/,
  );
  assert.match(listener, /CookieManager.getInstance\(\).getCookie/);
  assert.match(listener, /request.addRequestHeader\("Cookie", cookie\)/);
  assert.match(listener, /module.downloadFile\(/);
  assert.doesNotMatch(manager, /ACTION_SEND/);
  const learner = readFileSync(new URL('../src/Learner.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(learner, /onFileDownload/);
});

test('iOS prebuild disables script handlers, uses the real frame, and keeps the failed URL', () => {
  const impl = native.apple(source('apple/RNCWebViewImpl.m'));
  assert.doesNotMatch(impl, /addScriptMessageHandler:|addUserScript:|html5HistoryAPIShimSource/);
  assert.match(impl, /navigationAction.targetFrame.isMainFrame/);
  assert.match(impl, /NSURLErrorFailingURLStringErrorKey/);
  assert.match(impl, /hasPrefix:\[home stringByAppendingString/);
  assert.match(impl, /decisionHandler\(WKPermissionDecisionPrompt\)/);
  assert.throws(() => native.apple('unknown version'));
});

test('Android hands the original popup request to the mounted WebView exactly once', () => {
  const files = android();
  const chrome = files['RNCWebChromeClient.java'];
  assert.match(chrome, /windows.put\(key, resultMsg\)/);
  assert.match(chrome, /putString\("targetUrl", key\)/);
  assert.match(chrome, /Message result = windows.remove\(key\)/);
  assert.match(chrome, /WebViewTransport\) result.obj\).setWebView\(view\)/);
  assert.doesNotMatch(chrome, /new WebView\(|postUrl|loadUrl/);
  assert.match(files['RNCWebViewManagerImpl.kt'], /attachWindow\(url, view\)[^]*?return/);
});

test('iOS adopts the WebKit window with its form submission still pending', () => {
  const impl = native.apple(source('apple/RNCWebViewImpl.m'));
  assert.match(impl, /configuration:configuration\]/);
  assert.match(impl, /lmsWindows\[key\] = child;[^]*?return child;/);
  assert.match(impl, /_webView = lmsWindows\[key\]/);
  assert.match(impl, /_webView.resumeWindow\(self\)/);
  assert.match(impl, /if \(!popup\) \[self visitSource\]/);
  assert.doesNotMatch(impl, /loadRequest:navigationAction.request|request.HTTPBody/);
});
