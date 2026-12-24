import { COMPANY_HEADERS } from '@open-lms/contracts';
import { act, cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../test/render';
import { LmsTab } from '../LmsTab';
import { pageLmsHeaders } from '../page-lms';

const send = vi.hoisted(() => vi.fn(() => Promise.resolve(new Response())));
// Before the first binding, which keeps the browser's own `fetch` for good.
window.fetch = send as typeof fetch;

const sentWith = () => {
  const [, init] = send.mock.lastCall as unknown as [unknown, RequestInit | undefined];
  return new Headers(init?.headers);
};
beforeEach(() => send.mockClear());

afterEach(cleanup);

it('says in every call to our own site which LMS the page is of', async () => {
  renderInTheme(<LmsTab id="lms-one" />);
  await window.fetch('/admin', { headers: { rsc: '1' } });
  expect(sentWith().get(COMPANY_HEADERS.page)).toBe('lms-one');
  expect(sentWith().get('rsc')).toBe('1');
  expect(pageLmsHeaders()).toEqual({ [COMPANY_HEADERS.page]: 'lms-one' });

  await window.fetch(new Request(new URL('/learner-api/x', window.location.href)));
  expect(sentWith().get(COMPANY_HEADERS.page)).toBe('lms-one');
});

it('tells no other site', async () => {
  renderInTheme(<LmsTab id="lms-one" />);
  await window.fetch('https://files.example.org/upload', { method: 'PUT' });
  expect(sentWith().has(COMPANY_HEADERS.page)).toBe(false);
});

it('asks to reload once another tab opens another LMS', () => {
  renderInTheme(<LmsTab id="lms-one" />);
  const hears = (newValue: string) =>
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'lms_open', newValue }));
    });
  hears('lms-one');
  expect(screen.queryByRole('dialog')).toBeNull();
  hears('lms-two');
  expect(screen.getByRole('dialog', { name: 'You opened another LMS' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Reload this page' })).toBeTruthy();
});
