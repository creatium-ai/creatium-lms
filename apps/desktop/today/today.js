/* global window, document */
import { dueLabel } from './dates.mjs';
import { coverPath } from '../chrome/covers.mjs';
const node = (id) => document.getElementById(id);
const aria = 'aria-label';
const whenInput = /** @type {HTMLInputElement} */ (node('when'));
const buttonById = (id) => /** @type {HTMLButtonElement} */ (node(id));
const dialog = document.querySelector('dialog');
const statusLine = node('status');
const list = node('courses');
const local = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
});

let selected;
let sequence = 0;

function localInput(time) {
  const offset = new Date(time).getTimezoneOffset();
  return new Date(time - offset * 60000).toISOString().slice(0, 16);
}

function edit(row) {
  selected = row;
  node('course').textContent = row.title;
  node('error').textContent = '';
  whenInput.min = localInput(Date.now() + 60000);
  whenInput.value = localInput(row.reminder || Date.now() + 3600000);
  node('remove').hidden = !row.reminder;
  dialog.showModal();
}

async function visit(row) {
  const opened = await window.today.open(row.key).catch(() => false);
  if (opened) {
    window.close();
    return;
  }
  statusLine.textContent = 'Could not open the course. Refresh your due dates and try again.';
}

// Chromium uses the computer's regional clock for native time fields. The
// presets, saved times, calendar and quiet hours all use that same renderer.
function showReminder(small, at) {
  small.textContent = 'Reminder · ' + local.format(at) + ' ';
  const clock = document.createElement('input');
  clock.type = 'time';
  clock.value = localInput(at).slice(11);
  clock.readOnly = true;
  clock.tabIndex = -1;
  clock.className = 'clock';
  clock.setAttribute(aria, 'Reminder time');
  small.append(clock);
}

function entry(row, current, primary) {
  const template = document.querySelector('template');
  const article = /** @type {HTMLElement} */ (template.content.firstElementChild.cloneNode(true));
  article.classList.toggle('current', current);
  const button = /** @type {HTMLButtonElement} */ (article.querySelector('.remind'));
  button.querySelector('span').textContent = row.reminder ? 'Change' : 'Remind me';
  button.setAttribute(
    aria,
    (row.reminder ? 'Change reminder for ' : 'Remind me about ') + row.title,
  );
  button.addEventListener('click', () => edit(row));
  const resume = /** @type {HTMLButtonElement} */ (article.querySelector('.continue'));
  resume.classList.toggle('primary', primary);
  resume.textContent = primary ? 'Continue' : 'Open';
  resume.setAttribute(aria, resume.textContent + ' ' + row.title);
  resume.onclick = () => visit(row);
  button.title = button.getAttribute(aria);
  article.querySelector('strong').textContent = row.title;
  article.querySelector('.open').addEventListener('click', () => visit(row));
  const small = article.querySelector('small');
  small.textContent = dueLabel(row.due, Date.now());
  small.classList.toggle('late', row.due <= Date.now());
  if (row.reminder) {
    const saved = document.createElement('small');
    showReminder(saved, row.reminder);
    small.after(saved);
  }
  const image = article.querySelector('img');
  const cover = coverPath(row.cover);
  if (cover) {
    image.onload = () => {
      image.hidden = false;
    };
    image.src = cover;
  }
  return article;
}

function render(rows, highlight) {
  const now = Date.now();
  // The main process has already filtered for access and sorted by deadline.
  const primary = rows.find((row) => row.started);
  let last;
  for (const row of rows) {
    const label = dueLabel(row.due, now);
    if (label !== last) {
      const title = document.createElement('h2');
      title.className = 'sr';
      title.textContent = label === 'Due today' ? 'Today' : label;
      list.append(title);
      last = label;
    }
    list.append(entry(row, highlight === row.key, primary === row));
  }
  const selectedRow = rows.find((row) => row.key === highlight);
  if (selectedRow && !dialog.open) {
    edit(selectedRow);
  }
}

async function refresh() {
  const version = ++sequence;
  list.replaceChildren();
  dialog.close();
  selected = undefined;
  node('home').hidden = node('empty').hidden = true;
  statusLine.textContent = 'Loading your courses…';
  const data = await window.today.list().catch(() => undefined);
  if (sequence !== version) {
    return;
  }
  if (!data) {
    statusLine.textContent = 'Could not load your courses. Check your connection, then refresh.';
    return;
  }
  node('address').textContent = data.name;
  if (data.away) {
    statusLine.textContent = 'Today is for ' + data.name + '.';
    node('home').textContent = 'Open ' + data.name;
    node('home').hidden = false;
    return;
  }
  if (!data.rows) {
    statusLine.textContent = 'Sign in on your learner home, then refresh your due dates.';
    return;
  }
  statusLine.textContent = '';
  node('empty').hidden = data.rows.length > 0;
  render(data.rows, data.highlight);
}

async function update(remove, when) {
  const error = node('error');
  buttonById('remove').disabled =
    buttonById('cancel').disabled =
    buttonById('save').disabled =
      true;
  try {
    if (remove) {
      await window.today.remove(selected.key);
    } else if (!(await window.today.remind(selected.key, when))) {
      error.textContent = 'Choose a future time while you still have course access.';
      return;
    }
    dialog.close();
    await refresh();
  } catch {
    error.textContent = 'Could not change the reminder. Try again.';
  } finally {
    buttonById('remove').disabled =
      buttonById('cancel').disabled =
      buttonById('save').disabled =
        false;
  }
}

node('home').onclick = () => window.today.home();
node('refresh').addEventListener('click', refresh);
node('cancel').addEventListener('click', () => dialog.close());
dialog.addEventListener('cancel', (event) => {
  if (buttonById('save').disabled) {
    event.preventDefault();
  }
});
node('remove').addEventListener('click', () => update(true));
dialog.addEventListener('preset', (event) =>
  update(false, /** @type {CustomEvent<number>} */ (event).detail),
);
document.querySelector('form').addEventListener('submit', (event) => {
  event.preventDefault();
  const value = whenInput.value;
  const when = new Date(value).getTime();
  if (!Number.isFinite(when) || localInput(when) !== value) {
    node('error').textContent = 'That time does not exist. Pick another time.';
    return;
  }
  update(false, when);
});
window.today.onRefresh(refresh);
refresh();
