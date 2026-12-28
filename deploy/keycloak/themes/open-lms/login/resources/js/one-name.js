// Keycloak asks a new person for a first and a last name. The LMS asks for one name everywhere, so
// here too: this shows one field and sends Keycloak its two. Without this script both are asked for.
const LABEL = 'Your name';
const EXAMPLE = 'First and last name';
/** Keycloak has to have a last name. The LMS leaves this out of the name it takes over. */
const NO_LAST_NAME = '-';

/** "Asha Rao Iyer" is "Asha" and "Rao Iyer". An empty name stays empty, so Keycloak says so. */
function partsOf(name) {
  const [first = '', ...rest] = name.trim().split(/\s+/);
  return { first, last: first && (rest.join(' ') || NO_LAST_NAME) };
}

/** What is wrong with the last name is said under the one field. */
function moveError() {
  const [first, last] = ['firstName', 'lastName'].map((name) =>
    document.getElementById(`input-error-container-${name}`),
  );
  if (first && last && !first.textContent.trim() && last.textContent.trim()) {
    first.replaceChildren(...last.childNodes);
    document.getElementById('firstName').setAttribute('aria-invalid', 'true');
  }
}

function askOnce(form, first, last) {
  first.value = [first.value, last.value === NO_LAST_NAME ? '' : last.value].join(' ').trim();
  first.placeholder = EXAMPLE;
  first.autocomplete = 'name';
  const label = form.querySelector('label[for="firstName"]');
  (label?.querySelector('span') ?? label)?.replaceChildren(LABEL);
  moveError();
  form.classList.add('lms-one-name');
  form.addEventListener('formdata', ({ formData }) => {
    const parts = partsOf(first.value);
    formData.set('firstName', parts.first);
    formData.set('lastName', parts.last);
  });
}

document.addEventListener('DOMContentLoaded', () => {
  const form = document.getElementById('kc-update-profile-form');
  const [first, last] = ['firstName', 'lastName'].map((name) => form?.elements.namedItem(name));
  // A field someone else looks after cannot be changed, and an old browser cannot send two for one.
  if (first && last && !first.disabled && !last.disabled && 'FormDataEvent' in window) {
    askOnce(form, first, last);
  }
});
