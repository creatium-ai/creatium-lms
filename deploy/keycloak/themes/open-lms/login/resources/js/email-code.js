/* global document, window */
const resendDelay = 30;

function minutesAndSeconds(seconds) {
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

function showLifetime(input) {
  const actions = document.querySelector('#lms-code-more');
  const expiry = actions?.querySelector('#lms-expiry');
  const resend = actions?.querySelector('#lms-resend');
  if (!expiry || !resend) {
    return;
  }
  const remaining = Number(actions.dataset.remaining);
  const duration = Number(actions.dataset.validity);
  const start = Date.now();
  const label = resend.textContent;
  function tick() {
    const elapsed = Math.max(0, Math.floor((Date.now() - start) / 1000));
    const left = Math.max(0, remaining - elapsed);
    const wait = Math.max(0, resendDelay - (duration - left));
    expiry.textContent = left
      ? expiry.dataset.expires + ' ' + minutesAndSeconds(left)
      : expiry.dataset.expired;
    resend.disabled = wait > 0;
    resend.textContent = wait ? resend.dataset.wait + ' ' + minutesAndSeconds(wait) : label;
    input.disabled = !left;
    if (left) {
      window.setTimeout(tick, 1000);
    }
  }
  tick();
}
// Keep the server-rendered field for autofill, accessibility and no-script sign-in.
function addCodeSlots(input) {
  const field = document.createElement('span');
  field.className = 'lms-code-field';
  const digits = document.createElement('span');
  digits.className = 'lms-digits';
  digits.setAttribute('aria-hidden', 'true');
  const slots = Array.from({ length: 6 }, () => document.createElement('span'));
  digits.append(...slots);
  input.before(field);
  field.append(input, digits);
  input.inputMode = 'numeric';
  input.required = true;
  input.pattern = '[0-9]{6}';
  return slots;
}

function enhanceEmailCode() {
  const form = document.querySelector('#lms-code-form');
  const input = form?.querySelector('#code');
  if (!input || !form.requestSubmit || form.querySelector('.lms-digits')) {
    return;
  }
  const slots = addCodeSlots(input);
  form.noValidate = false;

  function paint() {
    const active = Math.min(input.selectionStart ?? input.value.length, slots.length - 1);
    slots.forEach((slot, index) => {
      slot.textContent = input.value[index] ?? '';
      slot.classList.toggle('current', index === active);
    });
  }

  input.addEventListener('input', (event) => {
    if (event.isComposing) {
      return;
    }
    const value = input.value.replace(/[\s-]/g, '');
    input.value = /^\d{0,6}$/.test(value) ? value : '';
    paint();
    if (input.value.length === slots.length && !input.readOnly) {
      form.requestSubmit();
    }
  });
  input.addEventListener('keyup', paint);
  input.addEventListener('click', paint);
  guardCodeSubmission(form, input, paint);
  showLifetime(input);
  paint();
  if (input.autofocus) {
    input.focus();
  }
}

function guardCodeSubmission(form, input, paint) {
  form.addEventListener('submit', (event) => {
    if (input.readOnly) {
      event.preventDefault();
      return;
    }
    input.readOnly = true;
    form.setAttribute('aria-busy', 'true');
  });
  window.addEventListener('pageshow', (event) => {
    if (!event.persisted) {
      return;
    }
    input.readOnly = false;
    form.removeAttribute('aria-busy');
    input.value = '';
    paint();
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', enhanceEmailCode);
} else {
  enhanceEmailCode();
}
