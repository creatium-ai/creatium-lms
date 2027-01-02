import type {
  CommunityPost,
  CommunityPostRow,
  CommunityPosts,
  CommunityReport,
} from '@open-lms/contracts';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { navigation, resetNavigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import { change, edit, post, reply } from '../actions';
import { askedOf, spacePath } from '../place';
import { Post } from '../Post';
import { Space } from '../Space';
import { cleaned } from '../words';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);
vi.mock('../actions', () => ({ post: vi.fn(), reply: vi.fn(), edit: vi.fn(), change: vi.fn() }));

const ID = '22222222-3333-4444-8555-666666666666';
const REPLY = '33333333-3333-4444-8555-666666666666';
const at = '2026-12-01T09:00:00.000000Z';
const row = (more: Partial<CommunityPostRow> = {}): CommunityPostRow => ({
  ...{ id: ID, title: 'Swap a shift', author: { name: 'Ana Ruiz' }, mine: false, at },
  ...{ replies: 2, closed: false, pinned: false, activeAt: at },
  ...more,
});
const list = (more: Partial<CommunityPosts> = {}): CommunityPosts => ({
  ...{ moderates: false, pinned: [], items: [row()], nextCursor: null },
  ...more,
});
const answer = { id: REPLY, author: null, mine: false, at, text: 'Ask Ben', edited: true };
const full = (more: Partial<CommunityPost> = {}): CommunityPost => ({
  ...{ id: ID, title: 'Swap a shift', author: { name: 'Ana Ruiz' }, mine: false, at, replies: 1 },
  ...{ closed: false, pinned: false, text: 'How?', edited: false, version: 4, moderates: false },
  ...{ items: [{ ...answer, version: 2 }], nextCursor: null },
  ...more,
});
const report: CommunityReport = {
  ...{ id: REPLY, postId: ID, title: 'Swap a shift', text: 'Bad words', isReply: true },
  ...{ author: { name: null }, people: 2, edited: false, deleted: null, at },
};
const showList = (page = list(), reports: CommunityReport[] = [], asked = {}) =>
  renderInTheme(<Space asked={asked} page={page} reports={reports} />);
const show = (it = full(), isLater = false) => renderInTheme(<Post post={it} isLater={isLater} />);
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const write = (name: string, value: string) =>
  fireEvent.change(screen.getByRole('textbox', { name }), { target: { value } });
const choices = (name: string) => {
  press(name);
  return screen.getAllByRole('menuitem').map(({ textContent }) => textContent);
};
const choose = (name: string) => fireEvent.click(screen.getByRole('menuitem', { name }));
const confirm = (name: string) =>
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name }));

beforeEach(() => {
  resetNavigation('/learner/community');
  for (const call of [post, reply, edit, change]) {
    vi.mocked(call).mockResolvedValue('done');
  }
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('the list', () => {
  it('says who wrote each post and how many replied, and opens it', () => {
    showList(list({ pinned: [row({ id: REPLY, title: 'Rules', pinned: true, closed: true })] }));
    const [first, second] = screen.getAllByRole('listitem');
    expect(first?.textContent).toMatch(/Rules.*Pinned.*Closed/);
    const link = within(second!).getByRole('link', { name: /Swap a shift.*Ana Ruiz.*2 replies/ });
    expect(link.getAttribute('href')).toBe(`/learner/community/${ID}`);
  });

  it('says what to do when it is empty, or when no post has the words', () => {
    const empty = list({ items: [] });
    showList(empty);
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.getByText('Nothing here yet')).toBeTruthy();
    cleanup();
    showList(empty, [], { search: 'xyz' });
    expect(screen.getByText(/No post has these words/)).toBeTruthy();
    expect(screen.getByRole('searchbox', { name: 'Search posts' })).toBeTruthy();
  });

  it('is a page of the menu, so it has no way back, and the initials of each writer', () => {
    showList();
    expect(screen.queryByRole('link', { name: /^Back/ })).toBeNull();
    expect(screen.getByText('AR').getAttribute('aria-hidden')).toBe('true');
  });

  it('keeps the search in the address of the next page', () => {
    showList(list({ nextCursor: 'n+1' }), [], { search: 'shift', cursor: 'c' });
    const older = screen.getByRole('link', { name: 'Older posts' }).getAttribute('href') ?? '';
    const asked = Object.fromEntries(new URL(older, 'https://example.test').searchParams);
    expect(askedOf(asked)).toEqual({ search: 'shift', cursor: 'n+1' });
    expect(screen.getByRole('link', { name: 'Newest posts' }).getAttribute('href')).toBe(
      spacePath({ search: 'shift' }),
    );
    expect(askedOf({ search: ['a', 'b'], cursor: ' ' })).toEqual({});
  });

  it('writes a post and opens it, with the same id for another try', async () => {
    vi.mocked(post).mockResolvedValueOnce('failed');
    showList();
    press('New post');
    expect(screen.getByRole('button', { name: 'Post' }).hasAttribute('disabled')).toBe(true);
    write('Title', ' Hello ');
    write('Text', 'One\u0007\r\nTwo');
    press('Post');
    expect((await screen.findByRole('alert')).textContent).toContain('Try again');
    press('Post');
    await waitFor(() => expect(navigation.push).toHaveBeenCalled());
    const [[first], [second]] = vi.mocked(post).mock.calls as [[{ id: string }], [unknown]];
    expect(first).toMatchObject({ title: 'Hello', text: 'One\nTwo' });
    expect(second).toEqual(first);
    expect(navigation.push).toHaveBeenCalledWith(`/learner/community/${first.id}`);
  });
});

describe('what was reported', () => {
  it('is removed after a question, or kept', async () => {
    showList(list({ moderates: true }), [report]);
    const area = within(screen.getByRole('region', { name: 'Reported' }));
    expect(area.getByText('Reported by 2 people')).toBeTruthy();
    expect(area.getByText('Reply by Someone')).toBeTruthy();
    press('Keep');
    await waitFor(() => expect(change).toHaveBeenCalledWith('keep', REPLY));
    await screen.findByText('Kept.');
    press('Remove');
    expect(change).toHaveBeenCalledTimes(1);
    confirm('Remove');
    await waitFor(() => expect(change).toHaveBeenCalledWith('remove', REPLY));
  });
});

describe('what was deleted after a report', () => {
  const shown = (more: Partial<CommunityReport>) => {
    showList(list({ moderates: true }), [{ ...report, ...more }]);
    return within(screen.getByRole('region', { name: 'Reported' }));
  };

  it('has one button, which ends it without a question', async () => {
    const area = shown({ deleted: 'by_writer' });
    expect(area.getByText('Deleted by its writer')).toBeTruthy();
    expect(area.getByText('Bad words')).toBeTruthy();
    expect(area.getAllByRole('button').map(({ textContent }) => textContent)).toEqual(['Done']);
    press('Done');
    await waitFor(() => expect(change).toHaveBeenCalledWith('remove', REPLY));
    await screen.findByText('Removed.');
  });

  it('opens only a post that is still there', () => {
    expect(
      shown({ deleted: 'by_writer' }).getByRole('link', { name: 'Swap a shift' }),
    ).toBeTruthy();
    cleanup();
    const post = shown({ deleted: 'by_writer', isReply: false });
    expect(post.queryByRole('link')).toBeNull();
    expect(post.getByText('Swap a shift')).toBeTruthy();
    cleanup();
    const reply = shown({ deleted: 'with_post', title: null });
    expect(reply.queryByRole('link')).toBeNull();
    expect(reply.getByText('Deleted post')).toBeTruthy();
    expect(reply.getByText('Deleted with its post')).toBeTruthy();
  });
});

it('says when what was reported was changed after that', () => {
  const page = list({ moderates: true });
  showList(page, [report]);
  expect(screen.queryByText('Edited')).toBeNull();
  cleanup();
  showList(page, [{ ...report, edited: true }]);
  const area = within(screen.getByRole('region', { name: 'Reported' }));
  expect(area.getByText('Edited')).toBeTruthy();
});

describe('one post', () => {
  it('shows a former member, what was changed, and links that are safe', () => {
    show(full({ text: 'See https://example.test/a or javascript:alert(1)' }));
    expect(screen.getByText('Former member')).toBeTruthy();
    expect(screen.getAllByText('Edited')).toHaveLength(1);
    const main = screen.getAllByRole('article')[0]!;
    expect(within(main).getAllByRole('link')).toHaveLength(1);
    expect(screen.getByRole('heading', { name: '1 reply' })).toBeTruthy();
  });

  it('adds a reply and empties the field', async () => {
    show();
    write('Your reply', 'Thanks');
    press('Reply');
    await screen.findByText('Your reply was added.');
    expect(reply).toHaveBeenCalledWith(ID, { id: expect.any(String) as string, text: 'Thanks' });
    expect(screen.getByRole<HTMLTextAreaElement>('textbox').value).toBe('');
    expect(navigation.refresh).toHaveBeenCalled();
  });

  it('keeps what was typed when the post was closed meanwhile', async () => {
    vi.mocked(reply).mockResolvedValue('closed');
    show();
    write('Your reply', 'Thanks');
    press('Reply');
    expect((await screen.findByRole('alert')).textContent).toContain('closed for new replies');
    expect(screen.getByRole<HTMLTextAreaElement>('textbox').value).toBe('Thanks');
  });

  it('has no field once it is closed', () => {
    show(full({ closed: true }));
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.getByText(/closed for new replies/)).toBeTruthy();
  });

  it('offers each person only what they may do', () => {
    show();
    expect(choices('Actions for Ana Ruiz')).toEqual(['Report']);
    cleanup();
    show(full({ mine: true }));
    expect(choices('Actions for what you wrote')).toEqual(['Edit', 'Delete']);
    cleanup();
    show(full({ moderates: true, pinned: true }));
    expect(choices('Actions for Ana Ruiz')).toEqual(['Unpin', 'Close for replies', 'Remove']);
    cleanup();
    show(full({ moderates: true }));
    expect(choices('Actions for Former member')).toEqual(['Remove']);
  });

  it('deletes my post after a question, and leads back to the list', async () => {
    show(full({ mine: true }));
    press('Actions for what you wrote');
    choose('Delete');
    expect(screen.getByRole('alertdialog').textContent).toContain('with all its replies');
    confirm('Delete');
    await waitFor(() => expect(navigation.push).toHaveBeenCalledWith('/learner/community'));
    expect(change).toHaveBeenCalledWith('delete', ID);
  });

  it('changes my post with the version I saw, and says so when it was changed before', async () => {
    vi.mocked(edit).mockResolvedValueOnce('changed');
    show(full({ mine: true, closed: true }));
    press('Actions for what you wrote');
    choose('Edit');
    write('Text', 'How, please?');
    press('Save');
    expect((await screen.findByRole('alert')).textContent).toContain('somewhere else');
    press('Save');
    await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull());
    const body = { title: 'Swap a shift', text: 'How, please?', version: 4 };
    expect(edit).toHaveBeenLastCalledWith(ID, body);
  });

  it('says that three are pinned already', async () => {
    vi.mocked(change).mockResolvedValue('full');
    show(full({ moderates: true }));
    press('Actions for Ana Ruiz');
    choose('Pin to the top');
    expect((await screen.findByRole('alert')).textContent).toContain('Unpin one first');
    expect(change).toHaveBeenCalledWith('pin', ID);
  });
});

it('takes hidden characters out of what was pasted, and keeps the lines', () => {
  expect(cleaned('a\u0000b\r\nc\td\u007F')).toBe('ab\nc\td');
});

describe('the space of a course', () => {
  const courseId = '44444444-3333-4444-8555-666666666666';
  const course = { id: courseId, title: 'Baking' };
  const path = `/courses/${courseId}/discussion`;
  const to = (name: string) => screen.getByRole('link', { name }).getAttribute('href');

  it('says which course it is of, and stays in it', () => {
    showList(list({ course, nextCursor: 'n' }), [], { courseId, search: 'shift', cursor: 'c' });
    expect(screen.getByRole('heading', { level: 1, name: 'Discussion' })).toBeTruthy();
    expect(screen.getByText('Baking')).toBeTruthy();
    expect(to('Back to the course')).toBe(`/courses/${courseId}`);
    expect(to('Newest posts')).toBe(`${path}?search=shift`);
    expect(to('Older posts')).toBe(`${path}?search=shift&cursor=n`);
  });

  it('leads whoever runs it back to where they change the course', () => {
    showList(list({ course, moderates: true }), [], { courseId });
    expect(to('Back to the course')).toBe(`/admin/courses/${courseId}`);
  });

  it('gets the post that is written there', async () => {
    showList(list({ course }), [], { courseId });
    press('New post');
    write('Title', 'Hello');
    write('Text', 'One');
    press('Post');
    await waitFor(() => expect(post).toHaveBeenCalledWith(expect.objectContaining({ courseId })));
  });

  it('is where a post leads back to, also once it is deleted', async () => {
    show(full({ mine: true, course }));
    expect(to('Back to Discussion')).toBe(path);
    press('Actions for what you wrote');
    choose('Delete');
    confirm('Delete');
    await waitFor(() => expect(navigation.push).toHaveBeenCalledWith(path));
  });
});
