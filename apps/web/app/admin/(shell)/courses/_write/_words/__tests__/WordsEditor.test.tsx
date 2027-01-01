import { PolicyDocInput, type PageDoc } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../../test/render';
import { noLayout, pasteText } from '../../../../../../../test/words-editor';
import { bold, heading, line, words } from '../../__tests__/pasted';
import WordsEditor from '../WordsEditor';

const SOURCE = '<h2>Rules</h2><p>Be <b>kind</b></p>';
const write = vi.fn<(doc: PageDoc) => void>();
const empty: PageDoc = { type: 'doc', content: [] };
const show = (more: { start?: PageDoc; error?: string } = {}) =>
  renderInTheme(
    <form onSubmit={(event) => event.preventDefault()}>
      <WordsEditor
        label="Text"
        placeholder="Write here"
        hint="A hint"
        start={empty}
        onChange={write}
        {...more}
      />
    </form>,
  );
const box = () => screen.getByRole('textbox', { name: 'Text' });
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const written = () => write.mock.calls.at(-1)?.[0].content;

beforeEach(() => {
  write.mockReset();
  noLayout();
});
afterEach(cleanup);

it('has the tools for words, lists and tables, and none for pictures or parts', () => {
  show();
  const names = within(screen.getByRole('toolbar', { name: /tools/i }))
    .getAllByRole('button')
    .map((tool) => tool.getAttribute('aria-label'));
  expect(names).toEqual(expect.arrayContaining(['Undo', 'Bold', 'Link', 'Table', 'Highlight']));
  expect(names.join(' ')).not.toMatch(/picture|embed|video|add/i);
});

it('shows pasted source as a page, and as text again when asked', async () => {
  show();
  pasteText(box(), SOURCE);
  expect(written()).toEqual([heading(2, words('Rules')), line(words('Be '), words('kind', bold))]);
  expect(box().querySelector('h2')?.textContent).toBe('Rules');
  await press('Keep as text');
  expect(written()).toEqual([line(words(SOURCE))]);
  expect(screen.queryByText('Pasted as HTML.')).toBeNull();
});

it('leaves what a policy cannot hold out of a paste', () => {
  show();
  pasteText(
    box(),
    `<h2>Rules</h2><aside>Mind</aside><details><summary>More</summary><p>Words</p></details>
     <figure data-video="https://www.youtube.com/watch?v=aaaaaaaaaaa"></figure>
     <img src="https://example.org/a.png" width="200"><p>End</p>`,
  );
  const doc = write.mock.calls.at(-1)?.[0];
  expect(PolicyDocInput.safeParse(doc).success).toBe(true);
  expect(JSON.stringify(doc)).toMatch(/Mind.*More.*Words.*End/);
  expect(screen.getByText(/Pictures were left out/)).toBeTruthy();
});

it('opens with what there is, and says what is wrong', () => {
  show({ start: { type: 'doc', content: [line(words('Be kind.'))] as never }, error: 'Too long' });
  expect(box().textContent).toBe('Be kind.');
  expect(box().getAttribute('aria-invalid')).toBe('true');
  const said = box().getAttribute('aria-describedby')?.split(' ') ?? [];
  expect(said.map((id) => document.getElementById(id)?.textContent)).toEqual([
    'Too long',
    'A hint',
  ]);
});

it('puts a link without sending the form around it', async () => {
  const sent = vi.fn();
  document.addEventListener('submit', sent);
  show();
  await press('Link');
  await userEvent.type(screen.getByRole('textbox', { name: 'Link address' }), 'example.org{Enter}');
  document.removeEventListener('submit', sent);
  expect(sent).not.toHaveBeenCalled();
  expect(JSON.stringify(written())).toContain('"href":"https://example.org');
});

it('waits with a link while somebody still composes a word', async () => {
  show();
  await press('Link');
  const address = screen.getByRole('textbox', { name: 'Link address' });
  await userEvent.type(address, 'example.org');
  fireEvent.keyDown(address, { key: 'Enter', isComposing: true });
  expect(screen.getByRole('textbox', { name: 'Link address' })).toBe(address);
  fireEvent.keyDown(address, { key: 'Enter' });
  expect(screen.queryByRole('textbox', { name: 'Link address' })).toBeNull();
});

it('puts a table, with its tools under it', async () => {
  show();
  await press('Table');
  await userEvent.click(screen.getByRole('button', { name: '2 columns, 2 rows' }));
  expect(written()?.[0]?.type).toBe('table');
  expect(screen.getByRole('toolbar', { name: 'Table tools' })).toBeTruthy();
});

it('leaves a picture from the computer out, and says so', async () => {
  show();
  // The editor says that it is ready one step later.
  await new Promise((ready) => setTimeout(ready));
  const files = [new File(['x'], 'a.png', { type: 'image/png' })];
  fireEvent.paste(box(), { clipboardData: { files, getData: () => '' } });
  expect(await screen.findByText(/Pictures were left out/)).toBeTruthy();
});
