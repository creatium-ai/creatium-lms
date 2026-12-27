/* global document */
import { choices } from './times.mjs';

const dialog = document.querySelector('dialog');
const menu = document.querySelector('#choices');
const field = document.querySelector('#when');
const form = dialog.querySelector('form');
const local = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

function button(label, time) {
  const choice = document.createElement('button');
  choice.type = 'button';
  choice.textContent = label;
  const clock = document.createElement('span');
  clock.textContent = local.format(time);
  choice.append(clock);
  choice.onclick = () => {
    if (document.querySelector('#save').disabled) {
      return;
    }
    const when = label === 'In 1 hour' ? Date.now() + 3600000 : time;
    if (when <= Date.now()) {
      populate();
      return;
    }
    field.value = new Date(when - new Date(when).getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 19);
    form.requestSubmit();
  };
  return choice;
}

function populate() {
  menu.replaceChildren(...choices(Date.now()).map(([label, at]) => button(label, at)));
}
dialog.addEventListener('beforetoggle', (event) => {
  if (event.newState === 'open') {
    populate();
  }
});
