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

const downloads = String.raw`val home = webView.lmsOrigin ?: return@DownloadListener
            if (!home.startsWith("https://") || !url.startsWith("$home/") ||
                Regex("""[\p{C}\p{Z}\\]""").containsMatchIn(url)) return@DownloadListener
            val module = webView.reactApplicationContext.getNativeModule`;

const windows = module.require('./windows.cjs');

function manager(source) {
  const code = replace(
    source,
    'val module = webView.reactApplicationContext.getNativeModule',
    downloads,
  );
  return replace(
    code,
    'val url = source.getString("uri")',
    `view.lmsOrigin = source.getString("baseUrl")
                val url = source.getString("uri")
                ${windows.attach}`,
  );
}

// The scanner may already have the camera permission, and Android then asks for nothing or only
// for the microphone. A page still needs a yes that names every device it gets.
const answerCapture = `private String capturePage;
    private boolean captureNamed;

    private void answerCapture(PermissionRequest request, String page, boolean named) {
        String[] devices = grantedPermissions.toArray(new String[0]);
        Activity owner = mWebView.getThemedReactContext().getCurrentActivity();
        if (owner == null || devices.length == 0 || !page.equals(mWebView.getUrl())) {
            request.deny();
            return;
        }
        if (named) {
            request.grant(devices);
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
            }).show();
    }

    `;

function chrome(source) {
  const guarded = replace(
    windows.chrome(source, replace),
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
  const grant = 'request.grant(grantedPermissions.toArray(new String[0]));';
  const edits = [
    [grant, 'answerCapture(request, page, false);'],
    [
      'this.permissionRequest = request;',
      `capturePage = page;
        captureNamed = grantedPermissions.isEmpty();
        $&`,
    ],
    [
      'permissionR' + grant.slice(1),
      'answerCapture(permissionRequest, capturePage, captureNamed);',
    ],
    ['private PermissionListener webviewPermissionsListener', answerCapture + '$&'],
  ];
  return edits.reduce((code, edit) => replace(code, ...edit), guarded);
}

// WebView skips shouldOverrideUrlLoading for POST. Run the same guard
// before sending a main-frame form, including the LMS sign-in handoff.
const forms = `@Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        if (!request.isForMainFrame() || "GET".equals(request.getMethod())) {
            return null;
        }
        java.util.concurrent.FutureTask<Boolean> blocked = new java.util.concurrent.FutureTask<>(
            () -> checkNavigation(view, request.getUrl().toString(),
                "POST".equals(request.getMethod()) ? java.util.Objects.toString(view.getUrl(), "about:blank") : null));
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

function requests(source) {
  const code = replace(
    source,
    'public boolean shouldOverrideUrlLoading(WebView view, String url) {',
    `$&
        return checkNavigation(view, url, null);
    }

    private boolean checkNavigation(WebView view, String url, String postFrom) {`,
  );
  const events = replace(
    code,
    'event.putDouble("lockIdentifier", lockIdentifier);',
    '$&\n            event.putString("mainDocumentURL", postFrom);',
  );
  // The upstream client emits a successful load even on DNS and TLS errors.
  return replace(events, 'emitFinishEvent(webView, failingUrl);', '');
}

function client(source) {
  const code = replace(
    requests(source),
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

// The legacy bridge cannot identify a message's frame or origin.
function messages(source) {
  const main = replace(
    source,
    'RNCWebView.this.onMessage(message.getData(), sourceOrigin.toString());',
    `if (!isMainFrame || !sourceOrigin.toString().equals(lmsOrigin)) return;
                  if (message.getType() != WebMessageCompat.TYPE_STRING) return;
                  $&`,
  );
  return replace(main, 'addJavascriptInterface(fallbackBridge, JAVASCRIPT_INTERFACE);', 'return;');
}

function android(read, write) {
  const view = 'RNCWebView.java';
  const code = replace(
    messages(read(view)),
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
  return module.require('./apple.cjs')(windows.apple(source, replace), replace);
}

module.exports = { android, apple, replace };
