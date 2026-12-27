/* global document, CustomEvent */
import { choices } from './times.mjs';

const dialog = document.querySelector('dialog');
const menu = document.querySelector('#choices');

function button(label, time) {
  const choice = document.createElement('button');
  choice.type = 'button';
  choice.textContent = label;
  const line = document.createElement('div');
  const clock = document.createElement('input');
  clock.type = 'time';
  clock.value = new Date(time - new Date(time).getTimezoneOffset() * 60000)
    .toISOString()
    .slice(11, 16);
  clock.readOnly = true;
  clock.tabIndex = -1;
  clock.className = 'clock';
  clock.setAttribute('aria-label', label);
  line.append(choice, clock);
  choice.onclick = () => {
    if (document.querySelector('#save').disabled) {
      return;
    }
    const when = label === 'In 1 hour' ? Date.now() + 3600000 : time;
    if (when <= Date.now()) {
      populate();
      return;
    }
    // A local clock time can occur twice when the clocks go back.
    dialog.dispatchEvent(new CustomEvent('preset', { detail: when }));
  };
  return line;
}

function populate() {
  menu.replaceChildren(
    ...choices(Date.now())
      .sort((a, b) => a[1] - b[1])
      .map(([label, at]) => button(label, at)),
  );
}
dialog.addEventListener('beforetoggle', (event) => {
  if (event.newState === 'open') {
    populate();
  }
});
