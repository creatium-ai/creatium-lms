/* global window, document */
const node = (id) => document.getElementById(id);
const dialog = document.querySelector('dialog');
const action = node('action');
const renew = node('renew');
const cancel = /** @type {HTMLButtonElement} */ (node('cancel'));
const input = (id) => /** @type {HTMLInputElement} */ (node(id));
const copy = 'Copy private link';
const make = 'Make a new link';
const replace = 'Replace link';
const ready = 'Copy this link before closing Calendar. You can’t retrieve it later.';
const states = {
  loading: ['Checking your calendar…'],
  window: ['Open your LMS window, then reopen Calendar.', 'Try again', 'reload'],
  auth: ['Sign in to your LMS, then try again.', 'Try again', 'read'],
  failed: [
    'Could not update the calendar link. Check your connection and try again.',
    'Try again',
    'read',
  ],
  changed: ['The link changed in another window. Check it again.', 'Check link', 'read'],
  new: ['Use this link to subscribe to updates.', 'Make a private link', 'make'],
  existing: ['Your existing link can’t be retrieved. You can replace it here.', make, 'confirm'],
  confirm: [
    'Your old link will stop working. Add the new link to each calendar you use.',
    replace,
    'replace',
  ],
  ready: [ready, copy, 'copy'],
  copied: ['Link copied. Keep it private.', copy, 'copy'],
};
const steps = [
  'In Google Calendar on the web, choose Other calendars → From URL. Paste the link and add the calendar.',
  'In Outlook, choose Add calendar → Subscribe from web. Paste the link and select Import.',
  'In Calendar on Mac, choose File → New Calendar Subscription. Paste the link and select Subscribe.',
];
let provider;
let running = false;

function display(state) {
  const [message, label, next] = states[state] ?? states.failed;
  const canCopy = next === 'copy';
  node('message').textContent = message;
  node('steps').textContent = canCopy ? steps[provider] : '';
  renew.hidden = !canCopy;
  action.hidden = !next;
  action.textContent = label;
  action.dataset.next = next;
  if (dialog.open) {
    if (state === 'confirm') {
      cancel.focus();
    } else if (next) {
      action.focus();
    }
  }
}
function clearCompany() {
  const bar = document.querySelector('header');
  if (bar) {
    bar.textContent = 'Settings';
  }
  document.querySelector('h1').removeAttribute('title');
}

async function run(next) {
  if (running) {
    return;
  }
  if (next === 'reload') {
    return window.location.reload();
  }
  if (next === 'confirm') {
    return display(next);
  }
  running = cancel.disabled = true;
  display('loading');
  const answer = await window.calendar.link(next).catch(() => 'failed');
  running = cancel.disabled = false;
  if (answer === 'window') {
    clearCompany();
  }
  display(answer);
}
for (const button of document.querySelectorAll('button')) {
  if (!button.hasAttribute('data-provider')) {
    continue;
  }
  button.onclick = () => {
    provider = button.dataset.provider;
    node('provider').textContent = button.firstElementChild.textContent;
    display('loading');
    dialog.showModal();
    run('read');
  };
}
action.onclick = () => run(action.dataset.next);
renew.onclick = () => display('confirm');
cancel.onclick = () => dialog.close();
dialog.oncancel = (event) => {
  if (running) {
    event.preventDefault();
  }
};

const now = new Date();
node('zone').textContent = Intl.DateTimeFormat().resolvedOptions().timeZone.replaceAll('_', ' ');
input('day').value = new Date(now.getTime() - now.getTimezoneOffset() * 60000 + 86400000)
  .toISOString()
  .slice(0, 10);
const form = document.querySelector('form');
form.onsubmit = async (event) => {
  event.preventDefault();
  const start = input('start').value;
  const end = input('end').value;
  const status = node('saved');
  if (start >= end) {
    status.textContent = 'Choose an end time after the start.';
    node('end').focus();
    return;
  }
  const fields = {
    start,
    end,
    day: input('day').value,
    weeks: Number(document.querySelector('select').value),
  };
  const button = form.querySelector('button');
  button.disabled = true;
  const result = await window.calendar.event(fields).catch(() => 'Could not save the event.');
  if (result === 'window') {
    clearCompany();
  }
  status.textContent = result === 'window' ? states.window[0] : result;
  button.disabled = false;
};
