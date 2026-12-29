/* global document,window */
const sections = [
  [
    'general',
    'General',
    'M4 7h9M17 7h3M4 17h3M11 17h9M17 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M11 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  ],
  ['notifications', 'Notifications', 'M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15zM10 20.5h4'],
  [
    'calendar',
    'Calendar',
    'M6.5 5.5h11q2.5 0 2.5 2.5v9.5q0 2.5-2.5 2.5h-11Q4 20 4 17.5V8q0-2.5 2.5-2.5M4 10h16M8.5 3.5v4M15.5 3.5v4',
  ],
  [
    'shortcut',
    'Shortcut',
    'M5.5 6h13Q21 6 21 8.5v7q0 2.5-2.5 2.5h-13Q3 18 3 15.5v-7Q3 6 5.5 6M7 10h.01M12 10h.01M17 10h.01M8 14h8',
  ],
  [
    'sites',
    'Your LMSs',
    'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M4 12h16M12 4c5 5 5 11 0 16M12 4c-5 5-5 11 0 16',
  ],
];

function link(section, pane) {
  const [key, label, d] = section;
  const button = document.createElement('button');
  if (key === pane) {
    button.setAttribute('aria-current', 'page');
  }
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', d);
  svg.append(path);
  button.append(svg, label);
  button.onclick = () => window.settingsPane.open(key);
  return button;
}

window.settingsPane.read().then(({ pane, mac, name, multiple }) => {
  const bar = document.createElement('header');
  bar.className = 'title';
  bar.textContent =
    name && (pane === 'calendar' || (multiple && pane === 'notifications'))
      ? 'Settings | ' + name
      : 'Settings';
  if (pane === 'calendar' && !name) {
    bar.textContent = 'Open your LMS window, then reopen Calendar.';
  }
  document.body.classList.toggle('mac', Boolean(mac));
  const nav = document.createElement('nav');
  nav.setAttribute('aria-label', 'Settings');
  nav.append(...sections.map((section) => link(section, pane)));
  document.body.prepend(bar, nav);
  for (const section of document.querySelectorAll('main[data-pane]')) {
    section.toggleAttribute('hidden', section.getAttribute('data-pane') !== pane);
  }
  const heading = document.querySelector('main:not([hidden]) h1');
  document.title = heading.textContent + ' | Settings';
  if (name) {
    heading.setAttribute('title', name);
  }
  heading.setAttribute('tabindex', '-1');
  /** @type {HTMLElement} */ (heading).focus();
});
window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !document.querySelector('dialog[open]')) {
    window.close();
  }
});
export {};
