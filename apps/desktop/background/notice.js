/* global window, document, ResizeObserver */
import { icon } from '../brand.mjs';
const button = (id) => /** @type {HTMLButtonElement} */ (document.getElementById(id));
window.notice.read().then(({ title, body, name, picture, action, later }) => {
  document.title = name;
  document.querySelector('img').src = picture || '../' + icon;
  document.querySelector('strong').textContent = title;
  document.querySelector('small').textContent = body;
  button('open').textContent = action;
  button('later').hidden = !later;
  new ResizeObserver(() => window.notice.size(document.body.offsetHeight)).observe(document.body);
});
button('open').onclick = () => window.notice.open();
button('later').onclick = () => window.notice.open(true);
button('close').onclick = () => window.close();
document.onkeydown = (event) => {
  if (event.key === 'Escape') {
    window.close();
  }
};
