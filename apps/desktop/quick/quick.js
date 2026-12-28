/* global window,document */
const node = (id) => document.getElementById(id);
const input = document.querySelector('input');
const choices = node('choices');
const statusLine = node('status');
const api = window.quick;
const photos = [
  'two-people-plans',
  'desk-forest',
  'notebook-window',
  'team-table',
  'two-people-notes',
  'desk-sunset',
  'phone-notes',
  'laptop-window',
];
let sequence = 0;
let selected = 0;
let timer;
let action;

function highlight(index) {
  const n = choices.childElementCount;
  if (!n) {
    return;
  }
  selected = (index + n) % n;
  const row = choices.children[selected];
  for (const option of choices.children) {
    option.setAttribute('aria-selected', String(option === row));
  }
  input.setAttribute('aria-activedescendant', row.id);
  row.scrollIntoView({ block: 'nearest' });
}

function option({ title, course, cover, kind }, index) {
  const template = document.querySelector('template');
  const row = /** @type {HTMLDivElement} */ (template.content.firstElementChild.cloneNode(true));
  row.id = 'choice-' + index;
  row.querySelector('strong').textContent = kind === 'Continue' ? 'Continue · ' + title : title;
  const detail = row.querySelector('small');
  detail.textContent = kind === 'Course' ? 'Course' : course;
  const image = row.querySelector('img');
  if (!course) {
    detail.remove();
  }
  // Keep the book visible until a bundled course cover has actually loaded.
  if (course && photos.includes(cover)) {
    image.onload = () => {
      image.hidden = false;
    };
    image.onerror = () => image.remove();
    image.src = '../../web/app/admin/(shell)/courses/_cover/photos/' + cover + '.webp';
  } else {
    image.remove();
  }
  row.onmousedown = (event) => event.preventDefault();
  row.onclick = () => openChoice(index);
  return row;
}

function clear() {
  sequence++;
  window.clearTimeout(timer);
  action = undefined;
  choices.replaceChildren();
  input.removeAttribute('aria-activedescendant');
  input.setAttribute('aria-expanded', 'false');
  statusLine.textContent = '';
  statusLine.className = '';
}

function render(answer) {
  let rows = answer?.rows;
  if (!answer) {
    action = api.signIn;
    rows = [{ title: 'Sign in' }];
  } else if (answer.offline) {
    action = () => refresh(0);
    rows = [{ title: 'Offline · Try again' }];
  }
  if (!rows?.length) {
    statusLine.textContent = 'No courses or lessons found.';
    return;
  }
  statusLine.textContent = '';
  choices.append(...rows.map(option));
  input.setAttribute('aria-expanded', 'true');
  statusLine.className = 'sr';
  statusLine.textContent = rows.length + ' results';
  highlight(0);
}

function refresh(delay) {
  clear();
  const turn = sequence;
  statusLine.textContent = 'Searching…';
  timer = window.setTimeout(async () => {
    const answer = await api.find(input.value).catch(() => ({ offline: true }));
    if (turn === sequence && answer !== undefined) {
      render(answer);
    }
  }, delay);
}

async function openChoice(index) {
  if (!choices.children[index]) {
    return;
  }
  if (action) {
    return action();
  }
  const turn = sequence;
  const result = await api.visit(index);
  if (turn !== sequence) {
    return;
  }
  if (result === 'refresh') {
    refresh(0);
  }
  if (result === 'offline') {
    clear();
    render({ offline: true });
  }
}

input.oninput = () => refresh(130);
input.onkeydown = (event) => {
  if (event.isComposing) {
    return;
  }
  if (event.key === 'Enter') {
    openChoice(selected);
  }
  if (['ArrowUp', 'ArrowDown'].includes(event.key)) {
    event.preventDefault();
    highlight(selected + (event.key === 'ArrowDown' ? 1 : -1));
  }
};
node('close').onclick = api.dismiss;
document.onkeydown = (event) => {
  if (event.key === 'Escape') {
    api.dismiss();
  }
};
window.onfocus = () => input.focus();
api.reset((name) => {
  clear();
  node('name').textContent = name;
  node('name').title = name || '';
  input.value = '';
  if (name) {
    input.focus();
    refresh(0);
  }
});
