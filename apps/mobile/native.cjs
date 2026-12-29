/* global module */
// Adapt only generated build sources. Check the pinned WebView's integration
// points at prebuild time so upgrades cannot silently drop a restriction.
function replace(source, match, value) {
  const next = source.replace(match, value);
  if (next === source) {
    throw new Error('WebView integration changed: ' + match);
  }
  return next;
}

const downloads = `webView.setDownloadListener { url, _, _, _, _ ->
            val uri = Uri.parse(url)
            if (uri.scheme == "https" && uri.host != null && uri.userInfo == null) {
                val send = android.content.Intent(android.content.Intent.ACTION_SEND)
                    .setType("text/plain").putExtra(android.content.Intent.EXTRA_TEXT, url)
                val chooser = android.content.Intent.createChooser(send, null)
                context.startActivity(chooser.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK))
            }
        }
        return RNCWebViewWrapper`;

function manager(source) {
  const code = replace(
    source,
    /webView\.setDownloadListener\(DownloadListener[\s\S]*?return RNCWebViewWrapper/,
    downloads,
  );
  return replace(
    code,
    'val url = source.getString("uri")',
    `view.lmsOrigin = source.getString("baseUrl")
                val url = source.getString("uri")`,
  );
}

const confirmCapture = `Activity owner = mWebView.getThemedReactContext().getCurrentActivity();
            String[] devices = grantedPermissions.toArray(new String[0]);
            if (owner == null || devices.length == 0) {
                request.deny();
                return;
            }
            String device = devices.length > 1 ? "camera and microphone"
                : (devices[0].equals(PermissionRequest.RESOURCE_AUDIO_CAPTURE) ? "microphone" : "camera");
            new android.app.AlertDialog.Builder(owner)
                .setMessage("Allow " + request.getOrigin().getAuthority() + " to use your " + device + "?")
                .setNegativeButton("Cancel", (dialog, which) -> request.deny())
                .setOnCancelListener(dialog -> request.deny())
                .setPositiveButton("Allow", (dialog, which) -> {
                    if (page.equals(mWebView.getUrl())) request.grant(devices);
                    else request.deny();
                }).show();`;

function chrome(source) {
  const guarded = replace(
    source,
    'grantedPermissions = new ArrayList<>();',
    `String page = mWebView.getUrl();
        String home = mWebView.lmsOrigin;
        if (home == null || page == null || !page.startsWith(home + "/")
                || !"https".equals(request.getOrigin().getScheme())) {
            request.deny();
            return;
        }
        if (permissionsRequestShown) {
            request.deny();
            return;
        }
        grantedPermissions = new ArrayList<>();`,
  );
  // The QR scanner may already have camera permission. A page still
  // needs consent when Android would otherwise skip its system dialog.
  return replace(
    guarded,
    'request.grant(grantedPermissions.toArray(new String[0]));',
    confirmCapture,
  );
}

// WebView skips shouldOverrideUrlLoading for POST. Run the same guard
// before sending a main-frame form, including the LMS sign-in handoff.
const forms = `@Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        if (!request.isForMainFrame() || "GET".equals(request.getMethod())) {
            return null;
        }
        java.util.concurrent.FutureTask<Boolean> blocked = new java.util.concurrent.FutureTask<>(
            () -> shouldOverrideUrlLoading(view, request.getUrl().toString()));
        view.post(blocked);
        try {
            if (!blocked.get(2, java.util.concurrent.TimeUnit.SECONDS)) return null;
        } catch (Exception unavailable) {
            blocked.cancel(false);
        }
        return new WebResourceResponse("text/plain", "UTF-8", 204, "No Content",
            java.util.Collections.emptyMap(), null);
    }

    @Override
    public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        if (!request.isForMainFrame()) {
            String scheme = request.getUrl().getScheme();
            return !("https".equals(scheme) || "about".equals(scheme));
        }`;

function client(source) {
  const code = replace(
    source,
    /@Override\s+public boolean shouldOverrideUrlLoading\(WebView view, WebResourceRequest request\) \{/,
    forms,
  );
  const frames = replace(
    code,
    'event.putBoolean("loading",',
    'event.putBoolean("isTopFrame", true);\n        event.putBoolean("loading",',
  );
  const guarded = replace(
    frames,
    /defaulting to allow loading\."\);([\s\S]*?)return false;/,
    'canceling navigation.");$1return true;',
  );
  return replace(
    guarded,
    /was interrupted while waiting for result\.", e\);([\s\S]*?)return false;/,
    'was interrupted.", e);$1return true;',
  );
}

function android(read, write) {
  const view = 'RNCWebView.java';
  const code = replace(
    read(view),
    'implements LifecycleEventListener {',
    'implements LifecycleEventListener {\n    public String lmsOrigin;',
  );
  write(
    view,
    replace(
      code,
      'private void injectJavascriptObject() {',
      'private void injectJavascriptObject() {\n      if (!messagingEnabled) return;',
    ),
  );
  write('RNCWebViewManagerImpl.kt', manager(read('RNCWebViewManagerImpl.kt')));
  write('RNCWebViewClient.java', client(read('RNCWebViewClient.java')));
  write('RNCWebChromeClient.java', chrome(read('RNCWebChromeClient.java')));
}

function apple(source) {
  // Even without an onMessage prop, upstream installs a JS history shim.
  let code = replace(source, /\/\/ Shim the HTML5 history API:[\s\S]*?name:HistoryShimName\];/, '');
  code = replace(
    code,
    /if\(self.enableApplePay\)\{[\s\S]*?addUserScript:self.injectedObjectJsonScript\];\s*\}/,
    '',
  );
  code = replace(
    code,
    '[request.URL isEqual:request.mainDocumentURL]',
    'navigationAction.targetFrame.isMainFrame',
  );
  code = replace(
    code,
    '@"didFailProvisionalNavigation": @YES,',
    `@"didFailProvisionalNavigation": @YES,
      @"url": error.userInfo[NSURLErrorFailingURLStringErrorKey] ?: event[@"url"] ?: @"",`,
  );
  return replace(
    code,
    'if (_mediaCapturePermissionGrantType ==',
    `NSString *home = _source[@"baseUrl"];
  if (!home || ![webView.URL.absoluteString hasPrefix:[home stringByAppendingString:@"/"]]
      || ![origin.protocol isEqualToString:@"https"]) {
    decisionHandler(WKPermissionDecisionDeny);
    return;
  }
  if (_mediaCapturePermissionGrantType ==`,
  );
}

module.exports = { android, apple, replace };
