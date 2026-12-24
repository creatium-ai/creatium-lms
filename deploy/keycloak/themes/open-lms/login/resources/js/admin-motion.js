/* global document, window, URL */
// Only admin entry forms opt in. Keep the server's still as a fallback.
(() => {
  const source = document.currentScript?.src;
  if (!source) {
    return;
  }

  function createShot(n) {
    const frame = document.createElement('figure');
    frame.className = 'adminShot';
    const image = document.createElement('img');
    const file = n === 1 ? 'admin-entry.webp' : 'scene-' + n + '.webp';
    image.alt = '';
    image.fetchPriority = n === 1 ? 'high' : 'low';
    image.src = new URL('../img/' + file, source).href;
    frame.append(image);
    return frame;
  }

  function start() {
    if (
      !document.querySelector(
        '#lms-code-form, #lms-email-code, #lms-broker-only, #kc-form-login',
      ) ||
      document.querySelector('link[href*="/learner/"], .adminReel')
    ) {
      return;
    }
    const preference = window.matchMedia('(prefers-reduced-motion: no-preference)');
    const reel = document.createElement('div');
    reel.className = 'adminReel';
    reel.setAttribute('aria-hidden', 'true');
    reel.dataset.motion = 'true';
    function sync() {
      if (!preference.matches) {
        reel.remove();
        return;
      }
      reel.replaceChildren(...[1, 2, 3, 4, 5].map(createShot));
      document.body.append(reel);
    }
    preference.addEventListener('change', sync);
    sync();
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
