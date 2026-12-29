/* global document, window */
const form = document.querySelector('form');
const submit = /** @type {HTMLButtonElement} */ (form.querySelector('[type=submit]'));
const field = (name) => document.getElementById(name);
const input = (id) => /** @type {HTMLInputElement} */ (field(id));
const enabled = input('enabled');
const problem = field('error');
const options = ['enabled', 'assigned', 'upcoming', 'overdue', 'quiet'];

function refresh() {
  form.querySelector('fieldset').disabled = !enabled.checked;
  input('start').disabled = input('end').disabled = !input('quiet').checked;
  problem.textContent = '';
}

function showHome(name) {
  form.hidden = true;
  field('address').classList.remove('sr');
  field('address').textContent = 'Reminders are for ' + name + '.';
  field('home').textContent = 'Open ' + name;
  field('home').hidden = false;
  field('home').onclick = () => window.reminders.home();
}

async function setup() {
  const saved = await window.reminders.read();
  if (!saved) {
    form.hidden = true;
    field('address').classList.remove('sr');
    field('address').textContent = 'Open this app from your LMS.';
    return;
  }
  if (saved.away) {
    return showHome(saved.name);
  }
  form.hidden = false;
  field('address').textContent = saved.name;
  form.setAttribute('aria-label', saved.name);
  for (const key of options) {
    input(key).checked = saved.options[key];
  }
  input('start').value = saved.options.start;
  input('end').value = saved.options.end;
  enabled.disabled = submit.disabled = false;
  refresh();
}

form.addEventListener('change', () => {
  refresh();
  form.classList.add('changed');
});
form.querySelector('[type=button]').addEventListener('click', () => window.close());
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  submit.disabled = true;
  try {
    const error = await window.reminders.save({
      enabled: enabled.checked,
      assigned: input('assigned').checked,
      upcoming: input('upcoming').checked,
      overdue: input('overdue').checked,
      quiet: input('quiet').checked,
      start: input('start').value || '21:00',
      end: input('end').value || '08:00',
    });
    if (!error) {
      window.close();
    } else if (typeof error === 'string') {
      problem.textContent = error;
    } else {
      showHome(error.name);
    }
  } catch {
    problem.textContent = 'Could not save notifications. Please try again.';
  } finally {
    submit.disabled = false;
  }
});
setup().catch(() => {
  field('address').classList.remove('sr');
  field('address').textContent = 'Could not load notifications. Try again.';
});
