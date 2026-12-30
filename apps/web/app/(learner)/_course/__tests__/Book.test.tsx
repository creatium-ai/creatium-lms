import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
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
  vi.unstubAllGlobals();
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
  expect(screen.queryByRole('status')).toBeNull();
  expect(window.location.search).toBe('?chapter=' + doc.book?.chapters[1]?.id);
  fireEvent.click(screen.getByRole('button', { name: 'Next: 2 Fish' }));
  expect(screen.getByText('Confirm')).toBeTruthy();
  fireEvent.keyDown(window, { key: 'ArrowLeft' });
  expect(document.activeElement?.textContent).toBe('1.1 Owls');
});
it('folds the contents after choosing on a phone', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  renderInTheme(
    <Book doc={doc} pictureAt={() => ''}>
      Confirm
    </Book>,
  );
  const summary = screen.getByText('Contents');
  fireEvent.click(summary);
  fireEvent.click(screen.getByText('1.1 Owls'));
  expect(summary.closest('details')?.open).toBe(false);
  expect(document.activeElement?.textContent).toBe('1.1 Owls');
});
it.each([
  [8, true],
  [9, false],
])('with %i chapters, opens with the list open: %s', (count, isOpen) => {
  const chapters = Array.from({ length: count }, (_, i) => ({
    id: `part-${i}`,
    title: `Part ${i + 1}`,
    level: 1 as const,
    content: [],
  }));
  renderInTheme(
    <Book doc={bookDoc(chapters)} pictureAt={() => ''}>
      Confirm
    </Book>,
  );
  const list = screen.getByText('Contents').closest('details')!;
  expect(list.open).toBe(isOpen);
  // It stays as the learner put it when they go to another chapter.
  list.open = !isOpen;
  fireEvent.click(screen.getByRole('button', { name: 'Next: 2 Part 2' }));
  expect(list.open).toBe(!isOpen);
});
it('prints the whole book in order and returns to the same chapter', () => {
  window.history.replaceState(null, '', '/?chapter=owls');
  renderInTheme(
    <Book doc={doc} pictureAt={() => ''}>
      Confirm
    </Book>,
  );
  fireEvent(window, new Event('beforeprint'));
  expect(screen.getAllByRole('heading').map((e) => e.textContent)).toEqual([
    'Birds',
    'Owls',
    'Fish',
  ]);
  fireEvent(window, new Event('afterprint'));
  expect(screen.getByRole('heading').textContent).toBe('1.1 Owls');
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
