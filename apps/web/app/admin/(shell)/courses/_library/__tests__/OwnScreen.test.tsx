import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { navigation, resetNavigation } from '../../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../../test/render';
import type { ListView } from '../../_list/load';
import type { PageWriterProps } from '../../_write/PageWriter';
import { OwnScreen } from '../OwnScreen';

const actions = vi.hoisted(() => ({ addItemAction: vi.fn(), keepPageAction: vi.fn() }));
vi.mock('../actions', () => actions);
vi.mock('../../_write/Writer', () => ({
  Writer: ({ onWritten, onClose }: PageWriterProps) => (
    <>
      <button onClick={() => onWritten({ title: 'Our plan', pageId: 'page-1' })}>Write</button>
      <button onClick={() => void onClose()}>Done</button>
    </>
  ),
}));
vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_cover/defaults', () => ({
  DEFAULT_PICTURES: [{ name: 'desk-forest', src: '/one.webp', shows: 'One' }],
}));

const OWN = '/admin/courses/library/own';
const NONE: ListView = {
  kind: 'courses',
  state: {
    q: null,
    status: null,
    type: null,
    category: null,
    after: null,
    page: null,
    look: 'cards',
    size: 25,
  },
  courses: [],
  next: null,
  recovered: false,
  categories: [],
  sections: null,
};
const PROBLEM: ListView = {
  kind: 'problem',
  state: NONE.state,
  problem: { kind: 'unavailable', reason: 'network' },
};

const add = () => screen.getByRole('button', { name: 'Add to library' });
const chooser = () => within(screen.getByRole('dialog', { name: 'What do you want to add?' }));
const dialog = () => within(screen.getByRole('dialog', { name: 'Add a web page' }));
const type = (name: string, value: string) =>
  userEvent.type(dialog().getByRole('textbox', { name: new RegExp(name) }), value);

async function sendPage(): Promise<void> {
  await userEvent.click(add());
  await userEvent.click(chooser().getByRole('button', { name: 'Web page' }));
  await type('Link', 'https://example.org/plan');
  await type('Title', 'Our plan');
  await userEvent.click(dialog().getByRole('button', { name: 'Add to library' }));
}

async function startPage(): Promise<void> {
  await userEvent.click(add());
  await userEvent.click(chooser().getByRole('button', { name: 'Write a page' }));
}

beforeEach(() => {
  // jsdom has no layout, so nothing to scroll.
  Element.prototype.scrollIntoView = vi.fn();
  resetNavigation(OWN);
  actions.addItemAction.mockReset();
  actions.keepPageAction.mockReset();
  window.sessionStorage.clear();
});
afterEach(cleanup);

describe('adding from the view of what is assigned on its own', () => {
  it('returns to a package type from Own while preserving the search', async () => {
    renderInTheme(
      <OwnScreen view={{ ...NONE, state: { ...NONE.state, q: 'safety' } }} hasPackageItems />,
    );
    await userEvent.click(screen.getByRole('combobox', { name: 'Library type' }));
    await userEvent.click(await screen.findByRole('option', { name: 'cmi5 packages' }));
    expect(navigation.push).toHaveBeenCalledWith('/admin/courses/library?q=safety&type=cmi5');
  });

  it('asks the same question as the library', async () => {
    renderInTheme(<OwnScreen view={NONE} />);
    await userEvent.click(add());
    for (const name of ['Web page', 'Coach', 'Assessment', 'Upload a video']) {
      expect(chooser().getByRole('button', { name })).toBeTruthy();
    }
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(add());
  });

  it('opens the page for something that is assigned on its own', async () => {
    renderInTheme(<OwnScreen view={NONE} />);
    await userEvent.click(add());
    await userEvent.click(chooser().getByRole('button', { name: 'Assessment' }));
    expect(navigation.push).toHaveBeenCalledTimes(1);
  });

  it('says that an item is in the library, which this view does not show, and leads there', async () => {
    actions.addItemAction.mockResolvedValue({ kind: 'added', title: 'Our plan' });
    renderInTheme(<OwnScreen view={NONE} />);
    await sendPage();
    const said = within(await screen.findByRole('status'));
    expect(said.getByText('Our plan is in the library.')).toBeTruthy();
    expect(said.getByRole('link', { name: 'Go to the library' }).getAttribute('href')).toBe(
      '/admin/courses/library',
    );
    expect(navigation.push).not.toHaveBeenCalled();
    // The next one starts without what was said about the last.
    await userEvent.click(add());
    expect(screen.queryByText('Our plan is in the library.')).toBeNull();
  });

  it('writes a page here, and says that it is in the library', async () => {
    actions.keepPageAction.mockImplementation(async ({ title, pageId }) => ({
      kind: 'kept',
      id: 'item-1',
      title,
      pageId,
    }));
    renderInTheme(<OwnScreen view={NONE} />);
    await startPage();
    await userEvent.click(screen.getByRole('button', { name: 'Write' }));
    await userEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(await screen.findByText('Our plan is in the library.')).toBeTruthy();
    expect(actions.keepPageAction).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Done' })).toBeNull();
  });

  it('says nothing about a page that was left empty', async () => {
    renderInTheme(<OwnScreen view={NONE} />);
    await startPage();
    await userEvent.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Done' })).toBeNull());
    expect(screen.queryByRole('status')).toBeNull();
    expect(actions.keepPageAction).not.toHaveBeenCalled();
  });

  it('keeps the form when it could not be added', async () => {
    actions.addItemAction.mockResolvedValue({ kind: 'unreachable' });
    renderInTheme(<OwnScreen view={NONE} />);
    await sendPage();
    expect(await dialog().findByRole('alert')).toBeTruthy();
    expect(screen.queryByText('Our plan is in the library.')).toBeNull();
  });

  it('is there when the courses could not be loaded', () => {
    renderInTheme(<OwnScreen view={PROBLEM} />);
    expect(add()).toBeTruthy();
  });
});
