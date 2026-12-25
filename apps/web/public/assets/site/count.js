/* global document, location, parent, window, addEventListener */
// Runs only inside the hidden, sandboxed frame of /assets/site/count, never on a page itself.
// What Google's script can see here is this empty frame, and what the page tells it below.
(() => {
  const { id, origin, paths } = document.currentScript.dataset;
  if (parent === window || location.href !== origin + '/assets/site/count') {
    return;
  }
  const pages = new Set(paths.split(' '));
  window.dataLayer = [];
  function gtag() {
    // Google's script takes only `arguments`, not an array.
    window.dataLayer.push(arguments);
  }
  gtag('consent', 'default', {
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
    analytics_storage: 'denied',
    functionality_storage: 'denied',
    personalization_storage: 'denied',
  });
  gtag('set', 'ads_data_redaction', true);
  gtag('js', new Date());

  let started = '';
  let sent = false;
  const titles = { '/': 'Home', '/sign-up': 'Sign up' };
  function start(path) {
    started = path;
    gtag('config', id, {
      page_location: origin + path,
      page_title: titles[path] ?? 'Documentation',
      page_referrer: '',
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
    });
    const script = document.createElement('script');
    script.src = `https://www.googletagmanager.com/gtag/js?id=${id}`;
    document.head.append(script);
  }

  addEventListener('message', ({ source, origin: sender, data }) => {
    if (source !== parent || sender !== origin || !data) {
      return;
    }
    if (!started && pages.has(data.visit)) {
      start(data.visit);
    }
    if (started === '/sign-up' && !sent && data.event === 'sign_up_started') {
      sent = true;
      gtag('event', 'sign_up_started');
    }
  });
})();
