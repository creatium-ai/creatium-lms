import type { PageDoc, PolicyWords } from '@open-lms/contracts';
import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { navigation, resetNavigation } from '../../../test/next-navigation';
import { renderInTheme } from '../../../test/render';
import { acceptPolicyAction } from '../accept-action';
import { AcceptPolicy } from '../AcceptPolicy';
import { PolicyContent } from '../PolicyContent';

vi.mock(
  'next/navigation',
  async () => (await import('../../../test/next-navigation')).navigationMock,
);
vi.mock('../accept-action', () => ({ acceptPolicyAction: vi.fn() }));

const accept = vi.mocked(acceptPolicyAction);
const POLICY = {
  id: '11111111-1111-4111-8111-111111111111',
  title: 'Code of conduct',
  version: 3,
  content: { kind: 'text', text: 'Be kind.' } as PolicyWords,
  left: 1,
};
const actor = userEvent.setup();
const show = (more: Partial<typeof POLICY> = {}) =>
  renderInTheme(<AcceptPolicy policy={{ ...POLICY, ...more }} signOutPath="/auth/sign-out" />);
const press = () => actor.click(screen.getByRole('button', { name: 'Accept' }));

beforeEach(() => {
  resetNavigation('/courses/abc');
  accept.mockReset();
  window.scrollTo = vi.fn() as never;
});
afterEach(cleanup);

describe('accepting', () => {
  it('sends the version that is on screen, then asks for the same address again', async () => {
    accept.mockResolvedValue('accepted');
    show();
    await press();
    expect(accept).toHaveBeenCalledWith(POLICY.id, 3);
    expect(navigation.refresh).toHaveBeenCalledTimes(1);
    expect(navigation.push).not.toHaveBeenCalled();
    expect(navigation.replace).not.toHaveBeenCalled();
  });

  it('says so when it was not saved, and stays', async () => {
    accept.mockRejectedValue(new Error('offline'));
    show();
    await press();
    expect(screen.getByRole('alert').textContent).toBe('That was not saved. Try again.');
    expect(navigation.refresh).not.toHaveBeenCalled();
  });

  it('shows the new words when they changed meanwhile', async () => {
    accept.mockResolvedValue('changed');
    show();
    await press();
    expect(screen.getByRole('alert').textContent).toMatch(/has just changed/);
    expect(navigation.refresh).toHaveBeenCalledTimes(1);
  });
});

it('starts the next policy with its own boxes, as its author left them', async () => {
  const list = (id: string, words: string) => ({
    ...POLICY,
    id,
    content: {
      kind: 'page',
      doc: {
        type: 'doc',
        content: [
          {
            type: 'taskList',
            content: [
              {
                type: 'taskItem',
                attrs: { checked: false },
                content: [{ type: 'paragraph', content: [{ type: 'text', text: words }] }],
              },
            ],
          },
        ],
      },
    } as PolicyWords,
  });
  const screenOf = (policy: typeof POLICY) => (
    <AcceptPolicy policy={policy} signOutPath="/auth/sign-out" />
  );
  const { rerender } = renderInTheme(screenOf(list(POLICY.id, 'Lock the screen')));
  await actor.click(await screen.findByRole('checkbox', { name: 'Lock the screen' }));
  rerender(screenOf(list('22222222-2222-4222-8222-222222222222', 'Shut the door')));
  const next = await screen.findByRole<HTMLInputElement>('checkbox', { name: 'Shut the door' });
  expect(next.checked).toBe(false);
});

it('says how many follow, only when some do', () => {
  show({ left: 3 });
  expect(screen.getByText('2 more after this')).toBeTruthy();
  cleanup();
  show();
  expect(screen.queryByText(/more after this/)).toBeNull();
});

describe('the words of a policy', () => {
  it('are text, whatever they look like', () => {
    const text = '<img src=x onerror=alert(1)>\n[a](javascript:alert(1))';
    const { container } = renderInTheme(<PolicyContent content={{ kind: 'text', text }} />);
    expect(container.textContent).toBe(text);
    expect(container.querySelector('img, a')).toBeNull();
  });

  it('have the look they were written with, and never run', async () => {
    const doc: PageDoc = {
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Rules' }] },
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Always', marks: [{ type: 'bold' }] },
            { type: 'text', text: '<img src=x onerror=alert(1)>' },
          ],
        },
      ],
    };
    const { container } = renderInTheme(<PolicyContent content={{ kind: 'page', doc }} />);
    expect(await screen.findByRole('heading', { name: 'Rules' })).toBeTruthy();
    expect(container.querySelector('strong')?.textContent).toBe('Always');
    expect(container.textContent).toContain('<img src=x onerror=alert(1)>');
    expect(container.querySelector('img, [contenteditable]')).toBeNull();
  });

  it('are a link in a new tab that tells the page nothing', () => {
    renderInTheme(<PolicyContent content={{ kind: 'link', url: 'https://example.test/rules' }} />);
    const link = screen.getByRole('link', { name: /Read the policy/ });
    expect(link.getAttribute('href')).toBe('https://example.test/rules');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it.each(['http://example.test', 'javascript:alert(1)', '/admin'])('are no link to %s', (url) => {
    renderInTheme(<PolicyContent content={{ kind: 'link', url }} />);
    expect(screen.queryByRole('link')).toBeNull();
  });
});
