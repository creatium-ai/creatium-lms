import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { bookDoc } from '@open-lms/contracts';
import { renderInTheme } from '../../../../test/render';
import { Book } from '../Book';
import { turnBy } from '../book-keys';

const doc = bookDoc(
  ['Birds', 'Owls', 'Fish'].map((title, i) => ({
    id: title.toLowerCase(),
    title,
    level: i === 1 ? 2 : 1,
    content: [],
  })),
);
afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
});
it('turns, focuses and announces, with confirmation only at the end', () => {
  window.history.replaceState(null, '', '/?chapter=stale');
  renderInTheme(
    <Book doc={doc} pictureAt={() => ''}>
      Confirm
    </Book>,
  );
  expect(screen.queryByText('Confirm')).toBeNull();
  fireEvent.keyDown(window, { key: 'ArrowRight' });
  expect(document.activeElement?.textContent).toBe('1.1 Owls');
  expect(screen.getByRole('status').textContent).toBe('1.1 Owls');
  expect(window.location.search).toBe('?chapter=' + doc.book?.chapters[1]?.id);
  fireEvent.click(screen.getByRole('button', { name: 'Next: 2 Fish' }));
  expect(screen.getByText('Confirm')).toBeTruthy();
  fireEvent.keyDown(window, { key: 'ArrowLeft' });
  expect(document.activeElement?.textContent).toBe('1.1 Owls');
});
it.each([
  'input',
  'textarea',
  'select',
  'video',
  'audio',
  'iframe',
  'object',
  'embed',
  'dialog',
  'div[contenteditable]',
  'div[role=menu]',
  'div[role=dialog]',
  'div.scroll',
])('leaves %s alone', (selector) => {
  const el = document.createElement(selector.split(/[.[]/)[0]!);
  if (selector.includes('role=')) {
    el.setAttribute('role', selector.includes('menu') ? 'menu' : 'dialog');
  }
  if (selector.includes('editable')) {
    el.setAttribute('contenteditable', 'true');
  }
  if (selector.includes('scroll')) {
    el.style.overflowX = 'auto';
    Object.defineProperty(el, 'scrollWidth', { value: 100 });
  }
  document.body.append(el);
  let step = 1;
  el.addEventListener('keydown', (event) => {
    step = turnBy(event);
  });
  fireEvent.keyDown(el, { key: 'ArrowRight' });
  el.remove();
  expect(step).toBe(0);
});
it.each(['altKey', 'ctrlKey', 'shiftKey', 'metaKey'])('respects %s', (modifier) => {
  expect(turnBy(new KeyboardEvent('keydown', { key: 'ArrowLeft', [modifier]: true }))).toBe(0);
});
