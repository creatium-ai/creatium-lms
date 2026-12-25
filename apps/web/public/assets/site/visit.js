/* global document, location */
// Counts a visit to this page. The page loads it only with SITE_ANALYTICS_GOOGLE_ID set.
{
  const frame = document.createElement('iframe');
  frame.referrerPolicy = 'no-referrer';
  frame.src = '/assets/site/count';
  frame.sandbox = 'allow-scripts';
  frame.hidden = true;
  frame.addEventListener('load', () => {
    // The sandbox has an opaque origin. Only the public path is passed to it.
    frame.contentWindow.postMessage({ visit: location.pathname }, '*');
  });
  document.body.append(frame);
}
