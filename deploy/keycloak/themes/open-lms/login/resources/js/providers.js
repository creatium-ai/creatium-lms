/* global document */
// Keep Keycloak's accessible names, login URLs and single-click handling intact.
document.addEventListener('DOMContentLoaded', () => {
  for (const link of document.querySelectorAll('#kc-social-providers a')) {
    const label = link.querySelector('span');
    if (!label) {
      continue;
    }
    const name = label.textContent.trim();
    if (link.querySelector('img[src$="/google.svg"]') && /\bGoogle$/i.test(name)) {
      label.textContent = 'Google';
    } else if (
      /^social-(sso|company-sso)$/i.test(link.id) ||
      /\b(company sso|with sso)$/i.test(name)
    ) {
      label.textContent = 'SSO';
      link.classList.add('lms-company');
    }
  }
});
