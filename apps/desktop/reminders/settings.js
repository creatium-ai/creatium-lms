/* global document, window */
const form = document.querySelector('form');
const submit = form.querySelector('[type=submit]');
const field = (name) => document.getElementById(name);
const enabled = field('enabled');
const problem = field('error');
const options = ['enabled', 'assigned', 'upcoming', 'overdue', 'quiet'];

function refresh() {
  form.querySelector('fieldset').disabled = !enabled.checked;
  field('start').disabled = field('end').disabled = !field('quiet').checked;
  problem.textContent = '';
}

async function setup() {
  const saved = await window.reminders.read();
  field('address').textContent = saved.name || 'Your LMS';
  for (const key of options) {
    field(key).checked = saved.options[key];
  }
  field('start').value = saved.options.start;
  field('end').value = saved.options.end;
  enabled.disabled = submit.disabled = false;
  refresh();
}

form.addEventListener('change', refresh);
form.querySelector('[type=button]').addEventListener('click', () => window.close());
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const values = Object.fromEntries(options.map((key) => [key, field(key).checked]));
  submit.disabled = true;
  try {
    const error = await window.reminders.save({
      ...values,
      start: field('start').value || '21:00',
      end: field('end').value || '08:00',
    });
    if (error) {
      problem.textContent = error;
    } else {
      window.close();
    }
  } catch {
    problem.textContent = 'Could not save notifications. Please try again.';
  } finally {
    submit.disabled = false;
  }
});
setup();
