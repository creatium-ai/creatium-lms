/* global module */
function apple(source, replace) {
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
    /if \(request\.mainDocumentURL\) \{[\s\S]*?\n {8}\}/,
    `if (navigationAction.sourceFrame.isMainFrame && [request.HTTPMethod isEqualToString:@"POST"]) {
          event[@"mainDocumentURL"] = navigationAction.sourceFrame.request.URL.absoluteString ?: @"";
        }`,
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

module.exports = apple;
