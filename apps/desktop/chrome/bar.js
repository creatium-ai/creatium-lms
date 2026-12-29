/* global document,window */
import { icon, name } from '../brand.mjs';
const label = 'aria-label';
const button = (id) => /** @type {HTMLButtonElement} */ (document.getElementById(id));
document.querySelector('img').src = '../' + icon;
for (const control of document.querySelectorAll('button')) {
  control.title = control.getAttribute(label) || '';
  control.onclick = () => window.bar[control.id]();
}
function render(state) {
  const site = button('switch');
  site.querySelector('span').textContent = state.name || name;
  site.title = 'Switch or add an LMS';
  site.setAttribute(label, (state.name || name) + ', ' + site.title);
  for (const key of ['back', 'forward', 'reload']) {
    button(key).disabled = !state[key];
  }
  document.body.classList.toggle('mac', Boolean(state.mac));
  document.querySelector('kbd').textContent = state.mac ? 'Cmd K' : 'Ctrl K';
  const today = button('today');
  today.classList.toggle('due', state.due);
  today.title = 'Today and next' + (state.due ? ', due today or overdue' : '');
  today.setAttribute(label, today.title);
}
window.bar.subscribe(render, () => button('switch').focus());
