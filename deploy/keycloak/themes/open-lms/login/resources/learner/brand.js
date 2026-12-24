/* global document, URL */
// Keycloak and the web app can have different origins. Keep the realm header on load failure.
(() => {
  function logoUrl({ logo, web } = {}) {
    if (!logo || !/^(https:\/\/|\/(?!\/))[^\\\s]+$/.test(logo)) {
      return null;
    }
    try {
      return logo.startsWith('/') ? new URL(logo, web).href : new URL(logo).href;
    } catch {
      return null;
    }
  }

  const header = document.querySelector('#kc-header-wrapper b');
  const src = logoUrl(document.currentScript?.dataset);
  if (!header || !src) {
    return;
  }
  const image = document.createElement('img');
  const previous = header.querySelector('img');
  const suffix = header.querySelector('small');
  image.alt = previous?.alt || header.firstChild?.textContent?.trim() || '';
  image.addEventListener('load', () => {
    header.replaceChildren(image);
    if (suffix) {
      header.append(suffix);
    }
  });
  image.src = src;
})();
