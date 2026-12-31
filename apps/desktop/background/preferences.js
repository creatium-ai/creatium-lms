/* global window, document */
const api = window.preferences;
const find = (selector) => document.querySelector(selector);
const startup = find('#startup');
const error = find('#error');
const dialog = find('dialog');
let selected;

function controls(group, address, devices, tool) {
  for (const button of group.querySelectorAll('[data-device]')) {
    const device = button.dataset.device;
    const state = { true: 'Allowed', false: 'Blocked' }[devices?.[device]] ?? 'Ask';
    button.textContent += ' (' + state + ')';
    button.onclick = async () => {
      error.textContent = '';
      try {
        await api.device(address, device, tool);
      } catch {
        error.textContent = 'Could not save this choice. Try again.';
      }
      await refresh();
    };
  }
}

function row({ address, name, devices, toolDevices }, multiple) {
  const item = find('template').content.firstElementChild.cloneNode(true);
  item.querySelector('strong').textContent = name;
  item.querySelector('small').textContent = address;
  const group = item.querySelector('.devices');
  for (const [origin, choices] of Object.entries(toolDevices ?? {})) {
    const label = document.createElement('small');
    label.textContent = origin;
    const buttons = group.cloneNode(true);
    buttons.setAttribute('role', 'group');
    buttons.setAttribute('aria-label', origin);
    controls(buttons, address, choices, origin);
    item.insertBefore(label, item.lastElementChild);
    item.insertBefore(buttons, item.lastElementChild);
  }
  controls(group, address, devices);
  item.querySelector('.notify').onclick = () => api.notifications(address);
  item.querySelector('.remove').hidden = !multiple;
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
    find('#support').hidden = data.supported;
    startup.checked = data.startup;
    startup.disabled = !data.supported;
    find('#status').textContent = data.addresses.length ? '' : 'Open this app from your LMS.';
    find('ul').replaceChildren(
      ...data.addresses.map((site) => row(site, data.addresses.length > 1)),
    );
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
    error.textContent = 'Could not finish removing this LMS. Restart the app and check Settings.';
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
window.addEventListener('focus', refresh);
refresh();
