/* global window, document */
window.notice.read().then(({ title, body }) => {
  document.querySelector('strong').textContent = title;
  document.querySelector('span').textContent = body;
});
document.querySelector('#open').onclick = () => window.notice.open();
document.querySelector('#close').onclick = () => window.close();
