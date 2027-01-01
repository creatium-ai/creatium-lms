import type { DomainJoinSettings } from '@open-lms/contracts';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../../test/render';
import { saveDomainJoin } from '../../_actions/domain-join';
import { DomainJoinCard } from '../DomainJoinCard';

vi.mock('../../_actions/domain-join', () => ({ saveDomainJoin: vi.fn() }));
const SETTINGS: DomainJoinSettings = {
  enabled: false,
  available: true,
  version: 2,
  proof: 'lms-join=' + 'a'.repeat(64),
  domains: [],
};
const show = (changes: Partial<DomainJoinSettings> = {}) => {
  renderInTheme(<DomainJoinCard settings={{ ...SETTINGS, ...changes }} />);
  fireEvent.click(screen.getByRole('button', { name: /^Join with a work email/ }));
};
const domains = () =>
  screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Work email domains' });
const input = (value: string) => fireEvent.change(domains(), { target: { value } });
const action = vi.mocked(saveDomainJoin);

afterEach(() => {
  cleanup();
  action.mockReset();
});

describe('work email settings', () => {
  it('starts off, shows the DNS value and saves only the changes with the version shown', async () => {
    const user = userEvent.setup();
    show();
    expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe('false');
    await user.click(screen.getByRole('button', { name: 'Copy TXT value' }));
    expect(await navigator.clipboard.readText()).toBe(SETTINGS.proof);
    input(' Example.org \n staff.example.org\n');
    await user.click(screen.getByRole('switch'));
    action.mockResolvedValue({
      kind: 'saved',
      settings: {
        ...SETTINGS,
        version: 3,
        enabled: true,
        domains: ['example.org', 'staff.example.org'],
      },
    });
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(action).toHaveBeenCalledWith({
      enabled: true,
      domains: ['Example.org', 'staff.example.org'],
      version: 2,
    });
    expect((await screen.findByText('Saved.')).closest('[role="status"]')).toBeTruthy();
    expect(domains().value).toBe('example.org\nstaff.example.org');
    expect(screen.getByRole('button', { name: /Join with a work email On/ })).toBeTruthy();
  });

  it('keeps what was typed when the DNS check fails', async () => {
    show();
    input('example.org');
    action.mockResolvedValue({ kind: 'dns' });
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/DNS/);
    expect(domains().value).toBe('example.org');
  });

  it('explains missing setup and still lets an admin turn joining off', async () => {
    show({ enabled: true, available: false, domains: ['example.org'] });
    expect(screen.getByText(/company address/)).toBeTruthy();
    await userEvent.click(screen.getByRole('switch'));
    action.mockResolvedValue({ kind: 'conflict' });
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(action).toHaveBeenCalledWith({ enabled: false, domains: ['example.org'], version: 2 });
    expect((await screen.findByRole('alert')).textContent).toMatch(/Reload/);
  });
});
