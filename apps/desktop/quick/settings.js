/* global document,window,Option */
const node = (id) => document.getElementById(id);
const enabled = /** @type {HTMLInputElement} */ (node('enabled'));
const mode = /** @type {HTMLSelectElement} */ (node('mode'));
const key = /** @type {HTMLSelectElement} */ (node('key'));
function sync() {
  mode.disabled = key.disabled = !enabled.checked;
}
window.binding.read().then(({ key: current, issue, mac }) => {
  node('modifier').textContent = mac ? 'Cmd' : 'Ctrl';
  for (const letter of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789') {
    key.add(new Option(letter, letter));
  }
  enabled.checked = Boolean(current);
  if (mac) {
    mode.options[1].textContent = 'Option';
  }
  const [, modifier, letter] = (current || 'CommandOrControl+Shift+L').split('+');
  mode.selectedIndex = modifier === 'Shift' ? 0 : 1;
  key.value = letter;
  node('issue').textContent = issue;
  sync();
});
enabled.onchange = sync;
node('cancel').onclick = () => window.close();
document.onkeydown = (event) => {
  if (event.key === 'Escape') {
    window.close();
  }
};
document.querySelector('form').onsubmit = async (event) => {
  event.preventDefault();
  const modifier = mode.selectedIndex === 0 ? 'Shift' : 'Alt';
  const value = enabled.checked ? 'CommandOrControl+' + modifier + '+' + key.value : null;
  const issue = await window.binding.save(value);
  if (issue) {
    node('issue').textContent = issue;
    key.focus();
  } else {
    window.close();
  }
};
