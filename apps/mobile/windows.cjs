/* global module */
// A token connects the React view to the browser's pending window. The engine
// keeps the request, including form data, cookies and the submitting origin.
const androidWindow = `private static final java.util.Map<String, Message> windows = new java.util.HashMap<>();

    @Override
    public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
        if (!isUserGesture || !mHasOnOpenWindowEvent) return false;
        String key = "lms-window:" + java.util.UUID.randomUUID();
        windows.put(key, resultMsg);
        view.postDelayed(() -> {
            Message expired = windows.remove(key);
            if (expired != null) expired.sendToTarget();
        }, 5000);
        WritableMap event = Arguments.createMap();
        event.putString("targetUrl", key);
        mWebView.dispatchEvent(view, new TopOpenWindowEvent(
            RNCWebViewWrapper.getReactTagFromWebView(view), event));
        return true;
    }

    public static void attachWindow(String key, WebView view) {
        Message result = windows.remove(key);
        if (result == null) return;
        ((WebView.WebViewTransport) result.obj).setWebView(view);
        result.sendToTarget();
    }`;

function chrome(source, replace) {
  return replace(
    source,
    /@Override\s+public boolean onCreateWindow[\s\S]*?\n {4}\}/,
    androidWindow,
  );
}

const attach = `if (url?.startsWith("lms-window:") == true) {
                    view.post { RNCWebChromeClient.attachWindow(url, view) }
                    return
                }`;

// WebKit requires a view created synchronously with its configuration. Hold
// the first policy decision until the new view has its own navigation guard.
const appleWindow = `static NSMutableDictionary<NSString *, RNCWKWebView *> *lmsWindows;

@interface RNCWKWebView (LmsWindow) <WKNavigationDelegate>
@end

@implementation RNCWKWebView (LmsWindow)
- (void)webView:(WKWebView *)view decidePolicyForNavigationAction:(WKNavigationAction *)action
    decisionHandler:(void (^)(WKNavigationActionPolicy))decide
{
  self.resumeWindow = ^(id<WKNavigationDelegate> delegate) {
    if (delegate) [delegate webView:view decidePolicyForNavigationAction:action decisionHandler:decide];
    else decide(WKNavigationActionPolicyCancel);
  };
}
@end
`;

const create = `  if (!_onOpenWindow) return nil;
  RNCWKWebView *child = [[RNCWKWebView alloc] initWithFrame:self.bounds configuration:configuration];
  child.navigationDelegate = child;
  BOOL post = [navigationAction.request.HTTPMethod isEqualToString:@"POST"];
  NSString *prefix = post ? @"lms-window:post:" : @"lms-window:";
  NSString *key = [prefix stringByAppendingString:NSUUID.UUID.UUIDString];
  if (!lmsWindows) lmsWindows = [NSMutableDictionary new];
  lmsWindows[key] = child;
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 5 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
    RNCWKWebView *expired = lmsWindows[key];
    [lmsWindows removeObjectForKey:key];
    if (expired.resumeWindow) expired.resumeWindow(nil);
    expired.resumeWindow = nil;
  });
  NSMutableDictionary *event = [self baseEvent];
  event[@"targetUrl"] = key;
  _onOpenWindow(event);
  return child;`;

function apple(source, replace) {
  let code = replace(
    source,
    '@interface RNCWKWebView : WKWebView',
    '$&\n@property (nonatomic, copy) void (^resumeWindow)(id<WKNavigationDelegate>);',
  );
  code = replace(code, '@interface RNCWebViewImpl ()', appleWindow + '\n$&');
  code = replace(
    code,
    / {2}if \(!navigationAction.targetFrame.isMainFrame\) \{[\s\S]*? {2}return nil;/,
    create,
  );
  code = replace(
    code,
    /if \(_onOpenWindow && !hasTargetFrame\) \{[\s\S]*?\n {4}\}/,
    `if (!hasTargetFrame) {
      decisionHandler(_onOpenWindow ? WKNavigationActionPolicyAllow : WKNavigationActionPolicyCancel);
      return;
    }`,
  );
  return mount(code, replace);
}

function mount(source, replace) {
  const code = replace(
    source,
    / {4}WKWebViewConfiguration \*wkWebViewConfig = \[self setUpWkWebViewConfig\];\s+_webView = .*?;/,
    `    NSString *key = _source[@"uri"];
    BOOL popup = [key hasPrefix:@"lms-window:"];
    if (popup) {
      _webView = lmsWindows[key];
      [lmsWindows removeObjectForKey:key];
      if (!_webView) return;
    } else {
  $&
    }`,
  );
  return replace(
    code,
    '    [self visitSource];',
    `    if (_webView.resumeWindow) _webView.resumeWindow(self);
    _webView.resumeWindow = nil;
    if (!popup) [self visitSource];`,
  );
}

module.exports = { apple, chrome, attach };
