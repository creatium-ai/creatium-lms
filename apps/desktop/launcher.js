/* global document, window */
import { icon } from './brand.mjs';
document.querySelector('img').src = icon;
document.body.classList.toggle('mac', window.desktop.mac);
const form = document.querySelector('form');
const input = document.querySelector('input');
const button = /** @type {HTMLButtonElement} */ (document.getElementById('open'));
const problem = document.querySelector('#problem');
const help = document.querySelector('.help');
const details = document.getElementById('help-text');
const list = document.querySelector('ul');

function clearError() {
  problem.textContent = '';
  input.removeAttribute('aria-invalid');
}

function setBusy(busy) {
  form.setAttribute('aria-busy', String(busy));
  button.disabled = input.disabled = busy;
  button.querySelector('span').textContent = busy ? 'Opening…' : 'Continue';
}

async function connect(address) {
  if (button.disabled) {
    return;
  }
  clearError();
  setBusy(true);
  let error;
  try {
    error = await window.desktop.connect(address);
  } catch {
    error = 'Could not open the window. Please try again.';
  }
  setBusy(false);
  if (error) {
    problem.textContent = error;
    input.setAttribute('aria-invalid', 'true');
    input.focus();
  } else {
    input.value = '';
    details.hidden = true;
    help.setAttribute('aria-expanded', 'false');
  }
}

async function refresh() {
  const addresses = await window.desktop.addresses();
  list.replaceChildren();
  for (const { address, name, host } of addresses) {
    const item = document.createElement('li');
    const link = document.createElement('button');
    link.type = 'button';
    link.textContent = name;
    if (name !== host) {
      const detail = document.createElement('small');
      detail.textContent = host;
      link.append(detail);
    }
    link.addEventListener('click', () => connect(address));
    item.append(link);
    list.append(item);
  }
  document.querySelector('aside').hidden = addresses.length === 0;
}

window.desktop.name().then((name) => {
  document.title = name;
  document.getElementById('app-name').textContent = name;
});

form.addEventListener('submit', (event) => {
  event.preventDefault();
  connect(input.value);
});
input.addEventListener('input', clearError);
help.addEventListener('click', () => {
  details.hidden = !details.hidden;
  help.setAttribute('aria-expanded', String(!details.hidden));
});
window.addEventListener('focus', refresh);
document.addEventListener('visibilitychange', refresh);
refresh();
