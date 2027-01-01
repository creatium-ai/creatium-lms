/* global document,window */
import { icon, name } from '../brand.mjs';
const label = 'aria-label';
const button = (id) => /** @type {HTMLButtonElement} */ (document.getElementById(id));
for (const control of document.querySelectorAll('button')) {
  control.title = control.getAttribute(label) || '';
  control.onclick = () => window.bar[control.id]();
}
function identity(state) {
  const site = button('switch');
  site.hidden = !state.multiple;
  document.getElementById('company').hidden = state.multiple;
  for (const group of [site, document.getElementById('company')]) {
    group.querySelector('span').textContent = state.name || name;
  }
  for (const picture of document.images) {
    picture.src = state.picture || '../' + icon;
  }
  site.title = 'Switch LMS';
  site.setAttribute(label, (state.name || name) + ', ' + site.title);
}
function render(state) {
  identity(state);
  for (const key of ['back', 'forward']) {
    button(key).disabled = !state[key];
  }
  for (const key of ['find', 'today']) {
    button(key).hidden = !state.signedIn;
  }
  for (const key of ['back', 'forward']) {
    button(key).hidden = !state.signedIn && !state[key];
  }
  document.body.classList.toggle('mac', Boolean(state.mac));
  const find = button('find');
  find.title = find.getAttribute(label) + (state.mac ? ' (Cmd K)' : ' (Ctrl K)');
  const today = button('today');
  today.classList.toggle('due', state.due);
  today.title = 'Today and next' + (state.due ? ', due today or overdue' : '');
  today.setAttribute(label, today.title);
  document.body.style.setProperty('--surface-action', state.color || '');
  document.querySelector('main').hidden = state.phase === 'ready';
  document.querySelector('header').hidden = state.phase === 'loading';
  document.querySelector('h1').textContent = state.message || state.company || 'Loading…';
  document.querySelector('main img').toggleAttribute('hidden', !state.company);
  button('retry').hidden = !state.message;
  document.querySelector('hr').hidden = state.phase !== 'loading';
}
window.bar.subscribe(render, () => button(button('find').hidden ? 'settings' : 'find').focus());
