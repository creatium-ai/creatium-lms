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

test('Android prebuild keeps frames, checks form navigation, gates capture and shares downloads', () => {
  const files = {};
  native.android(
    (name) => source('android/src/main/java/com/reactnativecommunity/webview/' + name),
    (name, code) => {
      files[name] = code;
    },
  );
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
  const manager = files['RNCWebViewManagerImpl.kt'];
  assert.match(manager, /ACTION_SEND/);
  assert.doesNotMatch(manager, /module.downloadFile\(/);
  assert.match(files['RNCWebView.java'], /if \(!messagingEnabled\) return/);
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
