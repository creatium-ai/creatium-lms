import { act, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { button, openEditor } from './openEditor';

it('prints from File, Ctrl+P and Cmd+P only while writing', async () => {
  const print = vi.spyOn(window, 'print').mockImplementation(() => {});
  const { body, unmount, editor } = await openEditor();
  const doc = editor.state.doc;
  await userEvent.click(button('File'));
  await userEvent.click(await screen.findByRole('menuitem', { name: 'Print or save as PDF' }));
  expect(print).toHaveBeenCalledOnce();
  act(() => editor.setEditable(false));
  expect(fireEvent.keyDown(body, { key: 'p', ctrlKey: true })).toBe(false);
  expect(fireEvent.keyDown(button('File'), { key: 'P', metaKey: true })).toBe(false);
  expect(fireEvent.keyDown(body, { key: 'p', ctrlKey: true, shiftKey: true })).toBe(true);
  expect(editor.state.doc).toBe(doc);
  unmount();
  fireEvent.keyDown(document, { key: 'p', ctrlKey: true });
  expect(print).toHaveBeenCalledTimes(3);
});

it('keeps the page and title and excludes the modal background, controls and outline', async () => {
  const { body, editor } = await openEditor();
  act(() => {
    editor.commands.setContent({
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Section' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Some words' }] },
        { type: 'embed', attrs: { title: 'Diagram', url: 'https://example.org' } },
        { type: 'package' },
      ],
    });
  });
  await userEvent.click(button('View'));
  await userEvent.click(await screen.findByRole('menuitem', { name: 'Show outline' }));
  const outline = screen.getByRole('navigation', { name: 'Lesson outline' });
  const style = document.querySelector<HTMLStyleElement>('style[data-page-print]')!;
  const media = style.sheet!.cssRules[0] as CSSMediaRule;
  expect(media.conditionText).toBe('print');
  const rules = Array.from(media.cssRules) as CSSStyleRule[];
  const hidden = rules.find((rule) => rule.style?.display === 'none')!.selectorText;
  expect(outline.closest(hidden)).toBeTruthy();
  expect(button('File').closest(hidden)).toBeTruthy();
  expect(document.body.firstElementChild?.matches(hidden)).toBe(true);
  expect(body.closest(hidden)).toBeNull();
  expect(button('Sample').closest(hidden)).toBeNull();
  expect(body.querySelector('p')?.textContent).toBe('Some words');
  expect(
    Array.from(body.querySelectorAll('[data-print-name]'), (el) =>
      el.getAttribute('data-print-name'),
    ),
  ).toEqual(['Diagram', 'SCORM package']);
  expect(style.textContent).toContain('break-after: avoid');
  expect(style.textContent).toContain('break-inside: avoid');
  expect(style.textContent).toContain('attr(href)');
});

it('prints every chapter of a book, not only the open one', async () => {
  const { body, editor } = await openEditor();
  act(() => void editor.commands.setContent('<p>First words</p>'));
  await userEvent.click(button('Make a book'));
  await userEvent.click(await screen.findByRole('button', { name: 'Add chapter' }));
  const title = await screen.findByLabelText('Chapter title');
  await userEvent.clear(title);
  await userEvent.type(title, 'Second');
  expect(body.isConnected && body.textContent).not.toBe('First words');
  const whole = () => document.querySelector('[data-print-book]');
  expect(whole()).toBeNull();
  fireEvent(window, new Event('beforeprint'));
  expect(whole()?.textContent).toContain('First words');
  expect(whole()?.textContent).toContain('Second');
  const style = document.querySelector<HTMLStyleElement>('style[data-page-print]')!;
  const rules = Array.from((style.sheet!.cssRules[0] as CSSMediaRule).cssRules) as CSSStyleRule[];
  const rest = rules.find((rule) => rule.selectorText?.includes('[data-print-book] ~'))!;
  expect(rest.style.display).toBe('none');
  expect(screen.getByLabelText('Chapter title').matches(rest.selectorText)).toBe(true);
  expect(document.querySelector('[data-lesson-words]')?.matches(rest.selectorText)).toBe(true);
  fireEvent(window, new Event('afterprint'));
  expect(whole()).toBeNull();
});
