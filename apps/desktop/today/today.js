/* global window, document */
const node = (id) => document.getElementById(id);
const dialog = document.querySelector('dialog');
const statusLine = node('status');
const list = node('courses');
const DAY = 86400000;
const local = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});
const date = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});
let selected;
let sequence = 0;

function heading(due, now) {
  const day = Math.floor(due / DAY) - Math.floor(now / DAY);
  const label = date.format(due);
  if (due <= now) {
    return 'Overdue · ' + label;
  }
  if (day === 0) {
    return 'Today · ' + label;
  }
  if (day === 1) {
    return 'Tomorrow · ' + label;
  }
  return new Date(due).toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function localInput(time) {
  const offset = new Date(time).getTimezoneOffset();
  return new Date(time - offset * 60000).toISOString().slice(0, 16);
}

function edit(row) {
  selected = row;
  node('course').textContent = row.title;
  node('error').textContent = '';
  node('when').min = localInput(Date.now() + 60000);
  node('when').value = localInput(row.reminder || Date.now() + 3600000);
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

function entry(row, current) {
  const article = node('entry').content.firstElementChild.cloneNode(true);
  article.classList.toggle('current', current);
  const button = article.querySelector('.remind');
  button.querySelector('span').textContent = row.reminder ? 'Change' : 'Remind me';
  button.setAttribute(
    'aria-label',
    (row.reminder ? 'Change reminder for ' : 'Remind me about ') + row.title,
  );
  button.addEventListener('click', () => edit(row));
  article.querySelector('strong').textContent = row.title;
  article.querySelector('.open').addEventListener('click', () => visit(row));
  const small = article.querySelector('small');
  small.textContent = row.started ? 'In progress' : 'Not started';
  if (row.reminder) {
    small.textContent = 'Reminder · ' + local.format(row.reminder);
  }
  if (current) {
    small.textContent = 'Reminder · Now';
  }
  return article;
}

function render(rows, highlight) {
  const now = Date.now();
  const future = rows.filter((row) => row.due > now);
  const overdue = rows.filter((row) => row.due <= now).reverse();
  let last;
  for (const row of [...future, ...overdue]) {
    const label = heading(row.due, now);
    if (label !== last) {
      const title = document.createElement('h2');
      title.textContent = label;
      list.append(title);
      last = label;
    }
    list.append(entry(row, highlight === row.key));
  }
  list.querySelector('.current')?.scrollIntoView({ block: 'nearest' });
}

async function refresh() {
  const version = ++sequence;
  list.replaceChildren();
  statusLine.textContent = 'Loading your courses…';
  const data = await window.today.list().catch(() => undefined);
  if (sequence !== version) {
    return;
  }
  if (!data) {
    statusLine.textContent = 'Could not load your courses. Check your connection, then refresh.';
    return;
  }
  node('address').textContent = data.address;
  if (!data.rows) {
    statusLine.textContent = 'Sign in on your learner home, then refresh your due dates.';
    return;
  }
  statusLine.textContent = data.rows.length ? '' : 'You have no upcoming or overdue courses.';
  render(data.rows, data.highlight);
}

async function update(remove) {
  const error = node('error');
  const when = new Date(node('when').value).getTime();
  node('remove').disabled = node('cancel').disabled = node('save').disabled = true;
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
    node('remove').disabled = node('cancel').disabled = node('save').disabled = false;
  }
}

node('refresh').addEventListener('click', refresh);
node('cancel').addEventListener('click', () => dialog.close());
dialog.addEventListener('cancel', (event) => {
  if (node('save').disabled) {
    event.preventDefault();
  }
});
node('remove').addEventListener('click', () => update(true));
document.querySelector('form').addEventListener('submit', (event) => {
  event.preventDefault();
  update(false);
});
window.today.onRefresh(refresh);
refresh();
