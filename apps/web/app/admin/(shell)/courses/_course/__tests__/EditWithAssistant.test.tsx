import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { aCourse } from '../../../../../../test/courses';
import { theModules } from '../../../../../../test/modules';
import { renderInTheme } from '../../../../../../test/render';
import type { ConnectOffer } from '../../../../../_mcp/offer';
import { CoursePanel, type CoursePanelProps } from '../CoursePanel';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const COUNTS = { modules: 2, items: 2 };
const OFFER: ConnectOffer = {
  url: 'https://learn.example.org/mcp',
  assistants: ['claude', 'chatgpt'],
};
const SHOWN: CoursePanelProps = {
  course: aCourse({ title: 'Onboarding', published: false, moduleCounts: COUNTS }),
  state: 'ready',
  content: { kind: 'modules', modules: theModules() },
  assistants: OFFER,
};
const show = (changes: Partial<CoursePanelProps> = {}) =>
  renderInTheme(<CoursePanel {...SHOWN} {...changes} />);
const way = () => screen.queryByRole('button', { name: /^Edit with/ });
const edit = () => screen.queryByRole('link', { name: 'Edit content' });
const open = () => {
  fireEvent.click(way() as HTMLElement);
  return within(screen.getByRole('dialog'));
};

afterEach(cleanup);

describe('editing a course with an assistant', () => {
  it('stands before the way to edit it by hand', () => {
    show();
    expect(way()?.textContent).toBe('Edit with Claude or ChatGPT');
    const after = way()?.compareDocumentPosition(edit() as HTMLElement);
    expect(after).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it.each([
    ['claude', 'Edit with Claude'],
    ['chatgpt', 'Edit with ChatGPT'],
  ] as const)('names only %s where the other one is off', (assistant, name) => {
    show({ assistants: { ...OFFER, assistants: [assistant] } });
    expect(way()?.textContent).toBe(name);
    expect(open().getByRole('heading', { name })).toBeTruthy();
  });

  it.each([
    [false, /Publishing stays here/],
    [true, /waits here until you press Apply/],
  ])('says what becomes of a change, published: %s', (published, said) => {
    show({ course: aCourse({ published, moduleCounts: COUNTS }) });
    expect(open().getByText(said)).toBeTruthy();
  });

  it.each<[string, Partial<CoursePanelProps>]>([
    [
      'who may not edit it',
      { content: { kind: 'modules', modules: theModules({ canChange: false }) } },
    ],
    ['whose course has nothing in it yet', { state: 'no_content' }],
    [
      'whose course could not be read',
      { content: { kind: 'problem', problem: { kind: 'forbidden' } } },
    ],
  ])('is not there for a person %s', (_who, changes) => {
    show(changes);
    expect(way()).toBeNull();
    expect(edit()).toBeNull();
  });

  it('leaves the page as it was where assistants are off', () => {
    show({ assistants: null });
    expect(way()).toBeNull();
    expect(edit()).toBeTruthy();
  });

  it('says how in a dialog, with an example of this course, and names no button that is not there', () => {
    show();
    const dialog = open();
    expect(dialog.getByRole('heading', { name: 'Edit with Claude or ChatGPT' })).toBeTruthy();
    expect(
      dialog.getByText('Connect once, then ask for changes. Publishing stays here.'),
    ).toBeTruthy();
    expect(dialog.getAllByRole('listitem')).toHaveLength(3);
    expect(dialog.getByText(OFFER.url)).toBeTruthy();
    expect(dialog.getByText('Make lesson 2 of “Onboarding” shorter')).toBeTruthy();
    // There is no such button yet.
    expect(dialog.queryByText(/Apply/)).toBeNull();
  });

  it.each(['Done', 'Close'])('gives the focus back when "%s" closes the dialog', async (name) => {
    show();
    way()?.focus();
    fireEvent.click(open().getByRole('button', { name }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(way());
  });
});
