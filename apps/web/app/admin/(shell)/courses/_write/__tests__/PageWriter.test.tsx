import { bookDoc, PageDocInput } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { PageBody } from '../../../../../_page/PageBody';
import PageWriter, { type PageWriterProps } from '../PageWriter';
import { CHANGED_COPY, STATE_TEXT, WRITE_COPY as C } from '../write-copy';

const ONE = '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a01';
const calls = vi.hoisted(() => ({ read: vi.fn(), add: vi.fn(), save: vi.fn() }));
vi.mock('../pages-client', async () => ({
  ...(await vi.importActual<Record<string, unknown>>('../pages-client')),
  PAGE_CALLS: calls,
}));

const doc = {
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'As it was' }] }],
};
const told = { onWritten: vi.fn(), onClose: vi.fn(), onLeave: vi.fn() };
const show = (props: Partial<PageWriterProps> = {}) =>
  renderInTheme(<PageWriter title="" pageId={null} {...told} {...props} />);
const body = () => screen.findByRole('textbox', { name: C.body });
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));
/** Puts one of the choices of the add menu on the page. */
const add = async (name: string) => {
  await press(C.plus);
  await userEvent.click(screen.getByRole('option', { name }));
};

beforeEach(() => {
  vi.resetAllMocks();
  // The editor asks where its words are on the screen, and this page has no layout.
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = () => new DOMRect();
  document.elementFromPoint = () => null;
  calls.add.mockResolvedValue({ ok: true, data: { id: ONE, revision: 1 } });
  calls.save.mockResolvedValue({ ok: true, data: { id: ONE, revision: 4 } });
  calls.read.mockResolvedValue({ ok: true, data: { id: ONE, revision: 3, doc } });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('converts a page, moves a chapter with focus and saves both bodies in one revision', async () => {
  show({ pageId: ONE, title: 'Guide' });
  await body();
  await press('Make a book');
  await screen.findByLabelText('Chapter title');
  expect((await body()).textContent).toBe('As it was');
  await press('Add chapter');
  const field = await screen.findByLabelText('Chapter title');
  fireEvent.change(field, { target: { value: 'Preface' } });
  await press('Move up');
  expect(document.activeElement?.textContent).toBe('1 Preface');
  await press(C.done);
  await waitFor(() => expect(calls.save).toHaveBeenCalled());
  const saved = PageDocInput.parse(calls.save.mock.calls.at(-1)?.[1]);
  expect(saved.book?.chapters.map((e) => e.at)).toEqual([0, 1]);
  expect(saved.content.at(-1)).toEqual(doc.content[0]);
});

it('names the entire family before deleting and allows cancellation', async () => {
  show({ pageId: ONE, title: 'Guide' });
  await body();
  await press('Make a book');
  await screen.findByLabelText('Chapter title');
  await press('Add chapter');
  await screen.findByLabelText('Chapter title');
  await press('Make subchapter');
  await press('1 New chapter');
  await screen.findByLabelText('Chapter title');
  await press('Delete chapter');
  await screen.findByText('You will delete 1 New chapter, 1.1 New chapter and all their content.');
  await press('Cancel');
  expect(screen.getByText('1.1 New chapter')).toBeTruthy();
  await press('Delete chapter');
  await press('Delete');
  await screen.findByLabelText('Chapter title');
  expect(screen.queryByText('1.1 New chapter')).toBeNull();
  expect((await body()).textContent).toBe('');
});

it('asks about one chapter in the singular', async () => {
  show({ pageId: ONE, title: 'Guide' });
  await body();
  await press('Make a book');
  await screen.findByLabelText('Chapter title');
  await press('Delete chapter');
  expect(
    await screen.findByText('You will delete 1 New chapter and all its content.'),
  ).toBeTruthy();
});

it('keeps the same enabled control focused and inserts after a family', async () => {
  show();
  await body();
  await press('Make a book');
  const title = await screen.findByLabelText<HTMLInputElement>('Chapter title');
  expect(document.activeElement).toBe(title);
  expect(title.hasAttribute('aria-invalid')).toBe(false);
  expect(title.selectionEnd).toBe(title.value.length);
  await userEvent.keyboard('Trees');
  expect(document.activeElement).toBe(title);
  await press('Add subchapter');
  await body();
  await press('Add chapter');
  await body();
  await press('1 Trees');
  await body();
  await press('Add chapter');
  await body();
  expect(screen.getByText('1.1 New chapter')).toBeTruthy();
  expect(screen.getByText('2 New chapter').getAttribute('aria-current')).toBe('true');
  await press('Make subchapter');
  expect(document.activeElement?.getAttribute('aria-label')).toBe('Make chapter');
  await press('Make chapter');
  await press('Move down');
  expect(document.activeElement?.textContent).toBe('3 New chapter');
  await press('Move up');
  expect(document.activeElement?.getAttribute('aria-label')).toBe('Move up');
  expect(screen.getByText(/now 2/)).toBeTruthy();
  await press('Delete chapter');
  await body();
  expect(screen.queryByText('Delete chapter?')).toBeNull();
});

it('keeps words across an empty title, Back, chapter changes and a revision conflict', async () => {
  const navigation = new EventTarget();
  vi.stubGlobal('navigation', navigation);
  vi.stubGlobal('confirm', () => false);
  const saved = bookDoc([{ id: 'start', level: 1, title: 'Start', content: [] }]);
  calls.read.mockResolvedValue({ ok: true, data: { id: ONE, revision: 3, doc: saved } });
  calls.save.mockResolvedValue({ ok: false, code: 'page_changed', passes: false });
  show({ pageId: ONE, title: 'Guide' });
  const title = 'Chapter title';
  const field = await screen.findByLabelText(title);
  expect(document.activeElement).not.toBe(field);
  fireEvent.change(field, { target: { value: '   ' } });
  expect(document.getElementById(field.getAttribute('aria-describedby')!)?.textContent).toMatch(
    /Enter a chapter title/,
  );
  const back = new Event('navigate', { cancelable: true });
  navigation.dispatchEvent(Object.assign(back, { navigationType: 'traverse' }));
  expect(back.defaultPrevented).toBe(true);
  await press('Add chapter');
  const page = await body();
  fireEvent.paste(page, { clipboardData: { files: [], getData: () => 'New words' } });
  await press(C.done);
  await screen.findByText(STATE_TEXT.missing_title);
  expect(calls.save).not.toHaveBeenCalled();
  await press('1 Missing title');
  fireEvent.change(await screen.findByLabelText(title), { target: { value: 'Before' } });
  await press(C.done);
  await screen.findByText(STATE_TEXT.changed);
  await press('2 New chapter');
  expect((await body()).textContent).toBe('New words');
  calls.save.mockClear();
  calls.save.mockResolvedValue({ ok: true, data: { id: ONE, revision: 5 } });
  calls.read.mockResolvedValue({ ok: true, data: { id: ONE, revision: 4, doc: saved } });
  await press('Keep mine');
  await waitFor(() =>
    expect(calls.save).toHaveBeenCalledWith({ id: ONE, revision: 4 }, expect.anything()),
  );
  expect(JSON.stringify(calls.save.mock.calls.at(-1))).toContain('New words');
});

describe('drafting a lesson', () => {
  const open = async (available = true) => {
    const send = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({ available }));
    vi.stubGlobal('fetch', send);
    show();
    await body();
    await press(C.draft);
    return send;
  };

  it('reviews, discards and then saves only the second draft as plain text', async () => {
    const send = await open();
    const field = await screen.findByRole('textbox', { name: C.topic });
    expect(document.activeElement).toBe(field);
    expect(screen.getByRole('button', { name: C.generate }).hasAttribute('disabled')).toBe(true);
    send.mockResolvedValueOnce(Response.json({ paragraphs: ['First draft'] }));
    await userEvent.type(field, '  Clouds {Enter}');
    await screen.findByText('First draft');
    expect(send).toHaveBeenLastCalledWith(
      '/admin-api/page-draft',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ topic: 'Clouds' }),
      }),
    );
    expect((await body()).textContent).toBe('');
    await press(C.discard);
    expect(screen.queryByText('First draft')).toBeNull();
    expect(calls.add).not.toHaveBeenCalled();
    const paragraphs = ['Second draft', '<b>Water droplets</b>'];
    send.mockResolvedValueOnce(Response.json({ paragraphs }));
    await press(C.generate);
    await screen.findByText(paragraphs[1]!);
    expect(calls.add).not.toHaveBeenCalled();
    await press(C.insertDraft);
    expect((await body()).textContent).toBe(paragraphs.join(''));
    await press(C.done);
    await waitFor(() =>
      expect(calls.add).toHaveBeenCalledExactlyOnceWith({
        type: 'doc',
        content: paragraphs.map((text) => ({
          type: 'paragraph',
          content: [{ type: 'text', text }],
        })),
      }),
    );
  });

  it('offers no generation when the company has no provider', async () => {
    const send = await open(false);
    await screen.findByText(C.unavailable);
    expect(screen.queryByRole('button', { name: C.generate })).toBeNull();
    expect(send).toHaveBeenCalledTimes(1);
    await press(C.cancel);
    expect(calls.add).not.toHaveBeenCalled();
  });

  it('keeps the topic after a failed request and closes with Escape', async () => {
    const send = await open();
    send.mockResolvedValueOnce(Response.json({}, { status: 502 }));
    const field = await screen.findByRole('textbox', { name: C.topic });
    await userEvent.type(field, 'Clouds{Enter}');
    await screen.findByText(C.draftFailed);
    expect(screen.getByDisplayValue('Clouds')).toBeTruthy();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('form', { name: C.draft })).toBeNull();
    expect(calls.add).not.toHaveBeenCalled();
  });

  it('keeps a late draft for review without changing the lesson or taking focus', async () => {
    const send = await open();
    let reply!: (response: Response) => void;
    send.mockReturnValueOnce(
      new Promise((resolve) => {
        reply = resolve;
      }),
    );
    await userEvent.type(await screen.findByRole('textbox', { name: C.topic }), 'Clouds{Enter}');
    await screen.findByText(C.generating);
    const page = await body();
    page.focus();
    fireEvent.paste(page, { clipboardData: { files: [], getData: () => 'My own words' } });
    await waitFor(() => expect(page.textContent).toBe('My own words'));
    reply(Response.json({ paragraphs: ['Late answer'] }));
    await screen.findByText('Late answer');
    expect(document.activeElement).toBe(page);
    expect(page.textContent).toBe('My own words');
    expect(screen.queryByText(C.insertDraft)).toBeNull();
    expect(screen.queryByText(C.draft)).toBeNull();
    await press(C.appendDraft);
    expect(Array.from(page.querySelectorAll('p'), (node) => node.textContent)).toEqual([
      'My own words',
      'Late answer',
    ]);
    expect(screen.queryByRole('form', { name: C.draft })).toBeNull();
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('keeps a reviewed draft through the add menu and typing, then discards only the draft', async () => {
    const send = await open();
    send.mockResolvedValueOnce(Response.json({ paragraphs: ['Draft to review'] }));
    await userEvent.type(await screen.findByRole('textbox', { name: C.topic }), 'Clouds{Enter}');
    await screen.findByText('Draft to review');
    await press(C.plus);
    expect(screen.getByText('Draft to review')).toBeTruthy();
    await userEvent.keyboard('{Escape}');
    const page = await body();
    fireEvent.paste(page, { clipboardData: { files: [], getData: () => 'My own words' } });
    await screen.findByRole('button', { name: C.appendDraft });
    expect(screen.getByText('Draft to review')).toBeTruthy();
    await press(C.discard);
    expect(screen.queryByText('Draft to review')).toBeNull();
    expect(page.textContent).toBe('My own words');
    expect(send).toHaveBeenCalledTimes(2);
  });
});

describe('the writing screen', () => {
  it('only skips pictures the author marked as decorative and saves that choice', async () => {
    const plain = { type: 'image', attrs: { pictureId: ONE, alt: '' } };
    const decoration = { ...plain, attrs: { ...plain.attrs, decorative: true } };
    const content = [...doc.content, decoration, plain];
    calls.read.mockResolvedValue({
      ok: true,
      data: { id: ONE, revision: 3, doc: { ...doc, content } },
    });
    show({ title: 'Hiking', pageId: ONE });
    await body();
    await press(C.more);
    await press('Check accessibility');
    const issue = 'Picture 2 needs a description';
    await press(issue);
    const box = await screen.findByRole('checkbox', { name: C.decorative });
    await userEvent.click(box);
    expect(await screen.findByText('No issues found.')).toBeTruthy();
    await userEvent.click(box);
    expect(await screen.findByText(issue)).toBeTruthy();
    await userEvent.click(box);
    await press(C.done);
    await waitFor(() =>
      expect(calls.save).toHaveBeenCalledWith(expect.objectContaining({ id: ONE }), {
        ...doc,
        content: [...doc.content, decoration, decoration],
      }),
    );
  });

  it('takes the author to each accessibility issue and clears it as they edit', async () => {
    const text = (value: string) => [{ type: 'text', text: value }];
    const picture = (alt: string) => ({
      type: 'image',
      attrs: { pictureId: ONE, alt, caption: 'Trail map' },
    });
    const table = (cell: string) => ({
      type: 'table',
      content: [
        {
          type: 'tableRow',
          content: [{ type: cell, content: [{ type: 'paragraph', content: text('Distance') }] }],
        },
      ],
    });
    const content = [
      ...doc.content,
      picture('The trail starts at the lake'),
      picture('  '),
      { type: 'heading', attrs: { level: 3 }, content: text('Route') },
      { type: 'heading', attrs: { level: 3 }, content: text('Weather') },
      table('tableHeader'),
      table('tableCell'),
    ];
    calls.read.mockResolvedValue({
      ok: true,
      data: { id: ONE, revision: 3, doc: { ...doc, content } },
    });
    show({ title: 'Hiking', pageId: ONE });
    const page = await body();
    await press(C.more);
    await press('Check accessibility');
    const pictureIssue = screen.getByRole('button', { name: 'Picture 2 needs a description' });
    expect(document.activeElement).toBe(pictureIssue);
    await userEvent.keyboard('{Enter}');
    const description = await screen.findByRole('textbox', { name: C.describe });
    await waitFor(() => expect(document.activeElement).toBe(description));
    expect(description.closest('figure')).toBe(page.querySelectorAll('figure')[1]);
    expect(calls.save).not.toHaveBeenCalled();
    await userEvent.type(description, 'The trail ends at the summit');
    expect(pictureIssue.isConnected).toBe(false);

    await press('Use Heading before Small heading');
    const style = screen.getByRole('combobox', { name: C.style });
    expect(style).toHaveProperty('value', 'small');
    await userEvent.selectOptions(style, 'heading');
    expect(page.querySelector('h2')?.textContent).toBe('Route');
    expect(screen.queryByText('Use Heading before Small heading')).toBeNull();

    await press('Table 2 needs headers');
    const tables = page.querySelectorAll('.tableWrapper');
    expect(page.querySelector('.tableWrapper.is-here')).toBe(tables[1]);
    await press('Use first row as headers');
    expect(page.querySelectorAll('th')).toHaveLength(2);
    expect(screen.getByText('No issues found.')).toBeTruthy();
    await press(C.undo);
    expect(await screen.findByText('Table 2 needs headers')).toBeTruthy();
  });

  it('keeps a title on its own as a lesson, and closes', async () => {
    show();
    await body();
    await userEvent.type(screen.getByRole('textbox', { name: C.title }), 'Safety first');
    await press(C.done);
    await waitFor(() => expect(told.onClose).toHaveBeenCalled());
    expect(told.onWritten).toHaveBeenCalledWith({ title: 'Safety first', pageId: ONE });
  });

  const statuses = () => screen.getAllByRole('status').map((status) => status.textContent);
  it('says so when only the title could not be kept', async () => {
    told.onClose.mockResolvedValue(false);
    show({ title: 'Kept', pageId: ONE });
    await body();
    await press(C.done);
    await waitFor(() => expect(statuses()).toContain(C.notKept));
  });

  it.each([
    [CHANGED_COPY.theirs, 'Theirs', ['Theirs']],
    [CHANGED_COPY.mine, 'Mine', []],
  ])('asks whose name a page keeps: %s', async (choice, title, settled) => {
    const settle = vi.fn();
    show({ title: 'Mine', pageId: ONE, renamed: { title: 'Theirs', settle } });
    await body();
    expect(statuses().join()).toContain('“Theirs”');
    await press(choice);
    expect(settle.mock.calls).toEqual([settled]);
    expect(screen.getByRole('textbox', { name: C.title })).toHaveProperty('value', title);
  });

  it('reports a heading-derived title without trailing whitespace at the title limit', async () => {
    const title = 'x'.repeat(199);
    calls.read.mockResolvedValue({
      ok: true,
      data: {
        id: ONE,
        revision: 3,
        doc: {
          type: 'doc',
          content: [
            {
              type: 'heading',
              attrs: { level: 2 },
              content: [{ type: 'text', text: `${title} beyond` }],
            },
          ],
        },
      },
    });
    show({ pageId: ONE });
    await body();
    await press(C.done);
    await waitFor(() => expect(told.onWritten).toHaveBeenCalledWith({ title, pageId: ONE }));
  });

  it('cuts a long title between two characters', async () => {
    show({ title: `${'a'.repeat(199)}🧗`, pageId: ONE });
    await body();
    await press(C.done);
    const title = 'a'.repeat(199);
    await waitFor(() => expect(told.onWritten).toHaveBeenCalledWith({ title, pageId: ONE }));
  });

  it('moves between matches with Enter in either field', async () => {
    show({ title: 'Kept', pageId: ONE });
    const page = await body();
    await press(C.more);
    await press(C.find);
    const input = screen.getByRole('textbox', { name: C.find });
    await userEvent.type(input, 's');
    expect(screen.getByText('1 of 2')).toBeTruthy();
    await userEvent.keyboard('{Enter}');
    expect(screen.getByText('2 of 2')).toBeTruthy();
    await userEvent.click(screen.getByRole('textbox', { name: C.replaceWith }));
    await userEvent.keyboard('{Enter}');
    expect(screen.getByText('1 of 2')).toBeTruthy();
    fireEvent.keyDown(page, { key: 'h', ctrlKey: true });
    expect(document.activeElement).toBe(input);
  });

  it('asks for the address of a link with Ctrl+K, and not with other keys held too', async () => {
    show({ title: 'Kept', pageId: ONE });
    const page = await body();
    fireEvent.keyDown(page, { key: 'k', ctrlKey: true, shiftKey: true });
    expect(screen.queryByRole('textbox', { name: C.linkAddress })).toBeNull();
    expect(fireEvent.keyDown(page, { key: 'k', ctrlKey: true })).toBe(false);
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: C.linkAddress }));
  });

  it('replaces words from its own panel, and says how many', async () => {
    show({ title: 'Kept', pageId: ONE });
    await body();
    await press(C.more);
    expect(screen.getByText('3 words')).toBeTruthy();
    await press(C.find);
    await userEvent.type(screen.getByRole('textbox', { name: C.find }), 'was');
    expect(screen.getByText('1 of 1')).toBeTruthy();
    await userEvent.type(screen.getByRole('textbox', { name: C.replaceWith }), 'is');
    await press(C.replaceAll);
    expect(screen.getByText('1 replaced')).toBeTruthy();
    expect((await body()).textContent).toBe('As it is');
  });

  it('puts an equation among the words', async () => {
    show();
    const page = await body();
    await add(C.math);
    await userEvent.type(screen.getByRole('textbox', { name: C.mathTyped }), 'a+b');
    await press(C.add);
    const typed = () => calls.add.mock.lastCall?.[0].content[0].content;
    await waitFor(() => expect(typed()).toEqual([{ type: 'math', attrs: { tex: 'a+b' } }]), {
      timeout: 5000,
    });
    expect(page.querySelector('[data-part]')).toBeTruthy();
  });

  it('lists the headings as they are written', async () => {
    const heading = {
      type: 'heading',
      attrs: { level: 2 },
      content: [{ type: 'text', text: 'Why' }],
    };
    const content = [{ type: 'contents' }, heading];
    calls.read.mockResolvedValue({
      ok: true,
      data: { id: ONE, revision: 3, doc: { ...doc, content } },
    });
    show({ title: 'Kept', pageId: ONE });
    await body();
    expect(await screen.findByRole('link', { name: 'Why', hidden: true })).toBeTruthy();
  });

  it('starts an empty page from a template, and offers none on a page with words', async () => {
    show();
    const page = await body();
    await press('Step by step');
    expect(page.textContent).toContain('Before you start');
    expect(screen.queryByRole('group', { name: C.startFrom })).toBeNull();
    await waitFor(() => expect(calls.add).toHaveBeenCalled(), { timeout: 5000 });
  });

  it('lets a press beside the templates reach the page under them', async () => {
    show();
    await body();
    const presses = (part: Element) => getComputedStyle(part).pointerEvents;
    expect(presses(screen.getByRole('group', { name: C.startFrom }))).toBe('none');
    expect(presses(screen.getByRole('button', { name: 'Step by step' }))).toBe('auto');
  });

  it('saves a glossary with one keyboard link per letter and editable definitions', async () => {
    const user = userEvent.setup();
    const { unmount } = show();
    const page = await body();
    await press('Glossary');
    const field = await screen.findByRole('textbox', { name: 'Terms and definitions' });
    await waitFor(() => expect(document.activeElement).toBe(field));
    await user.paste('Berry: A fruit\napple: A fruit with seeds\nApricot: A stone fruit');
    await user.tab();
    await user.tab();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(page.querySelectorAll('h2')).toHaveLength(2));
    expect(screen.queryByRole('group', { name: C.startFrom })).toBeNull();
    await press(C.done);
    await waitFor(() =>
      expect(told.onWritten).toHaveBeenCalledWith({ title: 'Glossary', pageId: ONE }),
    );
    const saved = PageDocInput.parse(calls.add.mock.calls[0]?.[0]);
    unmount();

    renderInTheme(<PageBody doc={saved} pictureAt={() => ''} />);
    const headings = screen.getAllByRole('heading', { level: 2 });
    expect(headings.map((node) => node.textContent)).toEqual(['A', 'B']);
    expect(screen.getAllByRole('link')).toHaveLength(2);
    for (const heading of headings) {
      await user.tab();
      const link = screen.getByRole('link', { name: heading.textContent ?? '' });
      expect(document.activeElement).toBe(link);
      expect(link.getAttribute('href')).toBe(`#${heading.id}`);
    }
    expect(
      screen
        .getAllByRole('paragraph')
        .slice(1)
        .map((node) => node.textContent),
    ).toEqual(['apple: A fruit with seeds', 'Apricot: A stone fruit', 'Berry: A fruit']);
  });

  it('keeps incomplete entries for correction and cancels without changing the page', async () => {
    show();
    await body();
    await press('Glossary');
    const field = await screen.findByRole('textbox', { name: 'Terms and definitions' });
    await press('Create glossary');
    expect(screen.getByText('Enter at least one term and definition.')).toBeTruthy();
    fireEvent.change(field, { target: { value: 'Pear: A fruit\nApple:' } });
    await press('Create glossary');
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText(/line 2/i)).toBeTruthy();
    expect((field as HTMLTextAreaElement).value).toBe('Pear: A fruit\nApple:');
    await userEvent.keyboard('{Escape}');
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Glossary' })),
    );
    expect(calls.add).not.toHaveBeenCalled();
  });

  it('keeps the lesson title and accepts pasted columns with colons in definitions', async () => {
    show({ title: 'Time' });
    const page = await body();
    await press('Glossary');
    const field = await screen.findByRole('textbox', { name: 'Terms and definitions' });
    fireEvent.change(field, { target: { value: '  Noon\t12:00 PM  \n\n Midnight\t12:00 AM' } });
    await press('Create glossary');
    expect(page.textContent).toContain('Noon: 12:00 PM');
    await press(C.done);
    await waitFor(() =>
      expect(told.onWritten).toHaveBeenCalledWith({ title: 'Time', pageId: ONE }),
    );
  });

  const blank = { type: 'paragraph' };
  it.each([
    { type: 'note', content: [blank] },
    {
      type: 'table',
      content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [blank] }] }],
    },
    {
      type: 'details',
      content: [{ type: 'detailsSummary' }, { type: 'detailsContent', content: [blank] }],
    },
    { type: 'heading', attrs: { level: 2 } },
  ])('never replaces a blank $type with a template', async (block) => {
    calls.read.mockResolvedValue({
      ok: true,
      data: { id: ONE, revision: 3, doc: { ...doc, content: [block] } },
    });
    show({ title: 'Kept', pageId: ONE });
    await body();
    expect(screen.queryByRole('group', { name: C.startFrom })).toBeNull();
    expect(calls.save).not.toHaveBeenCalled();
  });

  it('makes nothing when nothing was written', async () => {
    show();
    const line = (await body()).querySelector('p');
    expect(line?.dataset.placeholder).toBe(C.placeholder);
    await press(C.done);
    await waitFor(() => expect(told.onClose).toHaveBeenCalled());
    expect(calls.add).not.toHaveBeenCalled();
    expect(told.onWritten).not.toHaveBeenCalled();
  });

  it('opens a page as it was kept, and saves nothing by itself', async () => {
    show({ title: 'Kept', pageId: ONE });
    expect((await body()).textContent).toBe('As it was');
    expect(screen.queryByText(C.draft)).toBeNull();
    await press(C.done);
    await waitFor(() => expect(told.onClose).toHaveBeenCalled());
    expect(calls.save).not.toHaveBeenCalled();
  });

  it('adds a video by its address, and says it is saved', async () => {
    show();
    await body();
    await add(C.video);
    const address = () => screen.getByRole('textbox', { name: C.videoAddress });
    await userEvent.type(address(), 'not a video');
    await press(C.add);
    expect(screen.getByRole('alert').textContent).toBe(C.videoBad);
    await userEvent.clear(address());
    await userEvent.type(address(), 'youtu.be/abc123DEF45');
    await press(C.add);
    await screen.findByText(STATE_TEXT.saved, {}, { timeout: 5000 });
    const [sent] = calls.add.mock.calls[0] as [{ content: unknown[] }];
    expect(sent.content).toContainEqual({
      type: 'video',
      attrs: { url: 'https://youtu.be/abc123DEF45' },
    });
  });

  it('says that pictures in a paste are left out, until the next key', async () => {
    show();
    const page = await body();
    const html = '<p>From a document</p><p><img src="https://docs.example.org/a.png"></p>';
    const clipboardData = {
      files: [],
      getData: (kind: string) => (kind === 'text/html' ? html : ''),
    };
    fireEvent.paste(page, { clipboardData });
    expect(screen.getByText(C.leftOut)).toBeTruthy();
    expect(page.textContent).toContain('From a document');
    fireEvent.keyDown(page, { key: 'a' });
    expect(screen.queryByText(C.leftOut)).toBeNull();
  });

  it('keeps the last words when the page is left right after typing', async () => {
    const { unmount } = show();
    await body();
    await add(C.line);
    unmount();
    await waitFor(() => expect(told.onWritten).toHaveBeenCalledOnce());
    expect(calls.add).toHaveBeenCalledOnce();
  });

  it('asks before Back when the last words could not be kept', async () => {
    const navigation = new EventTarget();
    vi.stubGlobal('navigation', navigation);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const back = () => {
      const event = new Event('navigate', { cancelable: true });
      navigation.dispatchEvent(Object.assign(event, { navigationType: 'traverse' }));
      return event.defaultPrevented;
    };
    calls.add.mockResolvedValue({ ok: false, code: 'offline', passes: true });
    show();
    await body();
    expect(back()).toBe(false);
    await add(C.line);
    await press(C.done);
    await screen.findByRole('button', { name: C.leave });
    expect(back()).toBe(true);
    expect(confirm).toHaveBeenCalledExactlyOnceWith(C.leaveAsk);
    // Leaving without saving is what was asked for, so nothing more is sent.
    await press(C.leave);
    calls.add.mockClear();
    cleanup();
    expect(calls.add).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('offers to leave when nothing could be kept', async () => {
    calls.add.mockResolvedValue({ ok: false, code: 'offline', passes: true });
    show();
    await body();
    await userEvent.type(screen.getByRole('textbox', { name: C.title }), 'Safety');
    await press(C.done);
    await userEvent.click(await screen.findByRole('button', { name: C.leave }));
    expect(told.onLeave).toHaveBeenCalled();
    expect(told.onClose).not.toHaveBeenCalled();
  });
});

it('waits for the words of a choice before it saves', async () => {
  const saved = bookDoc([
    {
      id: 'start',
      level: 1,
      title: 'Start',
      content: [],
      choices: [{ label: 'Go on', to: 'end' }],
    },
    { id: 'end', level: 1, title: 'End', content: [] },
  ]);
  calls.read.mockResolvedValue({ ok: true, data: { id: ONE, revision: 3, doc: saved } });
  show({ pageId: ONE, title: 'Guide' });
  const field = await screen.findByRole('textbox', { name: 'Choice' });
  fireEvent.change(field, { target: { value: '' } });
  await press(C.done);
  await screen.findByText(STATE_TEXT.missing_choice);
  expect(calls.save).not.toHaveBeenCalled();
  fireEvent.change(field, { target: { value: 'Leave' } });
  await press(C.done);
  await waitFor(() => expect(calls.save).toHaveBeenCalled());
  const doc = PageDocInput.parse(calls.save.mock.calls.at(-1)?.[1]);
  expect(doc.book?.chapters[0]?.choices).toEqual([{ label: 'Leave', to: 'end' }]);
});

it('keeps the name of a page in place, and never goes on as a new page', async () => {
  calls.save.mockResolvedValue({ ok: false, code: 'not_found', passes: false });
  show({ pageId: ONE, title: 'Course wiki', isInPlace: true });
  await body();
  expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: C.title }).readOnly).toBe(true);
  await add(C.line);
  await press(C.done);
  await waitFor(() => expect(calls.save).toHaveBeenCalled());
  expect(await screen.findByText(STATE_TEXT.refused)).toBeTruthy();
  expect(calls.add).not.toHaveBeenCalled();
  expect(told.onClose).not.toHaveBeenCalled();
});
