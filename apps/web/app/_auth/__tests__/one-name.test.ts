import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';

/** The script of Keycloak's theme, which has no tests of its own with a page to draw in. */
const THEME = join(import.meta.dirname, '../../../../../deploy/keycloak/themes/open-lms/login');
const SCRIPT = readFileSync(`${THEME}/resources/js/one-name.js`, 'utf8');

interface Field {
  value?: string;
  error?: string;
  disabled?: boolean;
}

const drawn = (name: string, label: string, { value = '', error = '', disabled }: Field) => `
  <div class="pf-v5-c-form__group">
    <label for="${name}"><span>${label}</span> <span aria-hidden="true">*</span></label>
    <input id="${name}" name="${name}" value="${value}" ${disabled ? 'disabled' : ''}>
    <div id="input-error-container-${name}">${error && `<div>${error}</div>`}</div>
  </div>`;

/** Opens Keycloak's page for a new person's name, with the script in its head. */
function open(first: Field = {}, last: Field = {}) {
  document.body.innerHTML = `<form id="kc-update-profile-form">
    ${drawn('firstName', 'First name', first)}${drawn('lastName', 'Last name', last)}</form>`;
  let start: () => void = () => undefined;
  const listen = vi
    .spyOn(document, 'addEventListener')
    .mockImplementation((_, listener) => void (start = listener as () => void));
  new Function(SCRIPT)();
  listen.mockRestore();
  start();
}

const form = () => document.querySelector<HTMLFormElement>('form')!;
const field = () => document.querySelector<HTMLInputElement>('#firstName')!;
const label = () => document.querySelector('label[for="firstName"] > span')?.textContent;
const underField = () => document.querySelector('#input-error-container-firstName')?.textContent;
const isOneField = () => form().classList.contains('lms-one-name');

/** What a browser sends: it lets the page change the values first. */
function sent() {
  const formData = new FormData(form());
  form().dispatchEvent(Object.assign(new Event('formdata'), { formData }));
  return [formData.get('firstName'), formData.get('lastName')];
}

afterEach(() => vi.unstubAllGlobals());

it.each([
  ['Noa', ['Noa', '-']],
  ['  Asha   Rao Iyer ', ['Asha', 'Rao Iyer']],
  ['   ', ['', '']],
])('asks for one name and sends the two parts of "%s"', (typed, parts) => {
  vi.stubGlobal('FormDataEvent', Event);
  open();
  expect(isOneField()).toBe(true);
  expect(label()).toBe('Your name');
  expect(field().placeholder).toBe('First and last name');
  field().value = typed;
  expect(sent()).toEqual(parts);
});

it.each([
  [{ value: 'Noa' }, { value: '-' }, 'Noa'],
  [{ value: 'Noa' }, { value: 'Harbor' }, 'Noa Harbor'],
])('shows the name that is known already as one', (first, last, shown) => {
  vi.stubGlobal('FormDataEvent', Event);
  open(first, last);
  expect(field().value).toBe(shown);
});

it('says under the one field what is wrong with the last name', () => {
  vi.stubGlobal('FormDataEvent', Event);
  open({ value: 'Noa' }, { value: 'Har#bor', error: 'No signs' });
  expect(underField()).toBe('No signs');
  expect(field().getAttribute('aria-invalid')).toBe('true');
});

it('leaves both fields where the browser cannot send two for one', () => {
  vi.stubGlobal('FormDataEvent', undefined);
  Reflect.deleteProperty(window, 'FormDataEvent');
  open();
  expect(isOneField()).toBe(false);
  expect(label()).toBe('First name');
});

it('leaves both fields when someone else looks after the name', () => {
  vi.stubGlobal('FormDataEvent', Event);
  open({ value: 'Noa', disabled: true });
  expect(isOneField()).toBe(false);
});
