/* global document, window, URL */
// Keycloak renders the next step separately. Carry only the visual preference
// for this sign-in tab. Never use it for role checks or navigation.
(() => {
  const source = document.currentScript.src;
  const key = 'lms.codeProfile';

  function showLearner({ logo, web }) {
    const style = document.createElement('link');
    style.rel = 'stylesheet';
    style.href = new URL('../learner/learner.css?v=4f84d095', source).href;
    document.body.append(style);
    if (logo) {
      const brand = document.createElement('script');
      brand.src = new URL('../learner/brand.js?v=f35a3317', source).href;
      Object.assign(brand.dataset, { logo, web });
      document.head.append(brand);
    }
  }

  function focusOnNames(form) {
    const first = form.querySelector('#firstName');
    const last = form.querySelector('#lastName');
    if (!first || !last) {
      return;
    }
    const title = document.querySelector('#kc-page-title');
    if (title?.textContent.trim() === 'Update Account Information') {
      title.textContent = 'Confirm your name';
    }
    // Suppress only the stock onboarding reminder. Preserve errors and custom messages.
    const reminder = document.querySelector('.pf-v5-c-alert.pf-m-warning');
    if (
      reminder?.textContent.includes(
        'You need to update your user profile to activate your account.',
      )
    ) {
      reminder.remove();
    }
    hideVerifiedEmail(form);
  }

  function hideVerifiedEmail(form) {
    const email = form.querySelector('#email');
    if (email?.value && email.validity.valid && !form.querySelector('[aria-invalid="true"]')) {
      email.readOnly = true;
      email.closest('.pf-v5-c-form__group')?.setAttribute('hidden', '');
    }
  }

  function rememberPortal(form, tab, storage) {
    if (form.id === 'lms-code-form' || form.id === 'lms-email-code') {
      const learner = !!document.querySelector('link[href*="/learner/learner.css"]');
      const { logo, web } = document.querySelector('script[data-logo]')?.dataset ?? {};
      storage.setItem(key, JSON.stringify({ tab, learner, logo, web }));
      return true;
    }
    // Direct password sign-in starts on the authorization URL. Subsequent
    // challenges carry only the Keycloak tab id, including failed attempts.
    if (form.id !== 'kc-form-login') {
      return false;
    }
    const state = new URL(window.location.href).searchParams.get('state');
    if (state) {
      storage.setItem(key, JSON.stringify({ tab, learner: state.startsWith('learner-') }));
    }
    return false;
  }

  function apply() {
    const form = document.querySelector(
      '#lms-code-form, #lms-email-code, #kc-form-login, #kc-update-profile-form',
    );
    if (!form) {
      return;
    }
    const tab = new URL(form.action).searchParams.get('tab_id');
    if (!tab) {
      return;
    }
    try {
      const storage = window.sessionStorage;
      if (rememberPortal(form, tab, storage)) {
        return;
      }
      const saved = JSON.parse(storage.getItem(key));
      if (saved?.tab !== tab) {
        return;
      }
      if (saved.learner) {
        showLearner(saved);
      }
      if (form.id === 'kc-update-profile-form') {
        focusOnNames(form);
      }
    } catch {
      // Blocked storage leaves Keycloak's native form fully usable.
    }
  }
  document.addEventListener('DOMContentLoaded', apply, { once: true });
})();
