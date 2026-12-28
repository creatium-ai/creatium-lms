/* global window, document */
window.notice.read().then(({ title, body, name }) => {
  document.querySelector('small').textContent = name;
  document.title = name;
  document.querySelector('strong').textContent = title;
  document.querySelector('span').textContent = body;
});
document.getElementById('open').onclick = () => window.notice.open();
document.getElementById('close').onclick = () => window.close();
