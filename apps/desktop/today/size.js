/* global document,window,ResizeObserver */
const dialog = document.querySelector('dialog');
const main = document.querySelector('main');
function size() {
  const height = dialog.open ? Math.max(480, dialog.scrollHeight + 32) : main.offsetHeight;
  window.today.size(height);
}
const observer = new ResizeObserver(size);
observer.observe(main);
observer.observe(dialog);
dialog.addEventListener('toggle', size);
window.onkeydown = (event) => {
  if (event.key === 'Escape' && !dialog.open) {
    window.close();
  }
};
export {};
