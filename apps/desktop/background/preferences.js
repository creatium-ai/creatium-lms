/* global window, document */
const api = window.preferences;
const find = (selector) => document.querySelector(selector);
const startup = find('#startup');
const error = find('#error');
const dialog = find('dialog');
let selected;

function row({ address, name, devices }) {
  const item = find('template').content.firstElementChild.cloneNode(true);
  item.querySelector('strong').textContent = name;
  item.querySelector('small').textContent = address;
  for (const button of item.querySelectorAll('[data-device]')) {
    const device = button.dataset.device;
    const state = { true: 'Allowed', false: 'Blocked' }[devices?.[device]] ?? 'Ask';
    button.textContent += ' (' + state + ')';
    button.onclick = async () => {
      error.textContent = '';
      try {
        await api.device(address, device);
      } catch {
        error.textContent = 'Could not save this choice. Try again.';
      }
      await refresh();
    };
  }
  item.querySelector('.notify').onclick = () => api.notifications(address);
  item.querySelector('.remove').onclick = () => {
    selected = address;
    find('#address').textContent = address;
    dialog.returnValue = 'cancel';
    dialog.showModal();
  };
  return item;
}

async function refresh() {
  try {
    const data = await api.read();
    startup.closest('label').hidden = !data.supported;
    startup.checked = data.startup;
    startup.disabled = !data.supported;
    find('#status').textContent = data.addresses.length ? '' : 'Add an LMS to set reminders.';
    find('ul').replaceChildren(...data.addresses.map(row));
  } catch {
    find('#status').textContent = 'Could not load settings. Reopen this window to try again.';
  }
}

dialog.onclose = async () => {
  if (dialog.returnValue !== 'remove') {
    return;
  }
  error.textContent = '';
  try {
    await api.remove(selected);
  } catch {
    error.textContent = 'Could not clear this LMS. Try removing it again.';
  }
  await refresh();
};
startup.onchange = async () => {
  error.textContent = '';
  startup.disabled = true;
  try {
    await api.startup(startup.checked);
  } catch {
    error.textContent = 'Could not change startup. Check your computer’s login settings.';
  }
  await refresh();
};
find('#connectSite').onclick = () => api.add();
window.addEventListener('focus', refresh);
refresh();
