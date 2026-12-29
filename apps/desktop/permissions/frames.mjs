import { destination, webUrl } from '../address.mjs';

export function requester(page, origin, details) {
  if (page.isDestroyed() || page.mainFrame.origin !== origin) {
    return null;
  }
  if (details.embeddingOrigin && destination(origin, details.embeddingOrigin) !== 'inside') {
    return null;
  }
  const url = webUrl(details.requestingUrl);
  if (
    !url ||
    (details.securityOrigin && destination(url.origin, details.securityOrigin) !== 'inside')
  ) {
    return null;
  }
  const main = page.mainFrame;
  const frames = details.isMainFrame ? [main] : main.framesInSubtree.filter((f) => f !== main);
  const matches = frames.filter(
    (frame) => frame.origin === url.origin && frame.url === details.requestingUrl,
  );
  return matches.length === 1 ? matches[0] : null;
}

// Check Chromium's iframe policy in each embedding document.
export async function delegated(page, frame, features) {
  while (frame !== page.mainFrame) {
    const parent = frame.parent;
    if (!parent || !(await allows(page, parent, frame, features))) {
      return false;
    }
    frame = parent;
  }
  return true;
}

function allows(page, parent, frame, features) {
  const code = `(() => {
    const frames = [...document.querySelectorAll('iframe')];
    const matches = frames.length === 1 ? frames :
      frames.filter(frame => frame.src === ${JSON.stringify(frame.url)});
    return matches.length > 0 && matches.every(frame =>
      ${JSON.stringify(features)}.every(feature =>
        frame.featurePolicy.allowsFeature(feature, ${JSON.stringify(frame.origin)})
      )
    );
  })()`;
  return parent === page.mainFrame
    ? page.executeJavaScriptInIsolatedWorld(1, [{ code }])
    : parent.executeJavaScript(code);
}

// A focused lesson can receive Escape directly, without a window key event.
function listenForEscape(frame) {
  const code = `(() => {
    function escape(event) {
      if (event.key === 'Escape' && document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
    }
    document.addEventListener('keydown', escape, true);
    document.addEventListener('fullscreenchange', function changed() {
      if (!document.fullscreenElement) {
        document.removeEventListener('keydown', escape, true);
        document.removeEventListener('fullscreenchange', changed);
      }
    });
  })()`;
  void frame.executeJavaScript(code).catch(() => {});
}

export function fullscreen(page) {
  let until = 0;
  const reset = () => (until = 0);
  page.on('before-mouse-event', (_event, mouse) => {
    if (mouse.type === 'mouseUp' && mouse.button === 'left') {
      until = Date.now() + 1000;
    }
  });
  page.on('blur', reset);
  page.on('did-start-navigation', reset);
  page.on('enter-html-full-screen', () => listenForEscape(page.focusedFrame ?? page.mainFrame));
  page.on('before-input-event', (_event, input) => {
    if (input.type !== 'keyDown') {
      return;
    }
    if (
      ['Enter', ' '].includes(input.key) &&
      !input.isAutoRepeat &&
      !input.control &&
      !input.meta &&
      !input.alt
    ) {
      until = Date.now() + 1000;
    }
    if (input.key === 'Escape') {
      reset();
      const code = 'if (document.fullscreenElement) document.exitFullscreen()';
      void page.executeJavaScriptInIsolatedWorld(1, [{ code }]).catch(() => {});
    }
  });
  return () => {
    const activated = Date.now() < until;
    reset();
    return activated;
  };
}

export async function requestFullscreen(sender, scope, details) {
  const frame = requester(sender, scope.origin, details);
  return Boolean(
    frame &&
    scope.activated() &&
    (await delegated(sender, frame, ['fullscreen'])) &&
    requester(sender, scope.origin, details) === frame,
  );
}
