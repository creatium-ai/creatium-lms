import type { MessageReport } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { closeReport, turnMessages } from '../actions';
import { OnOff } from '../OnOff';
import { Reports } from '../Reports';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('../actions', () => ({ turnMessages: vi.fn(), closeReport: vi.fn() }));
vi.mock('../../../../../_lms/leave', () => ({ reloadPage: vi.fn() }));

const at = '2026-12-01T09:00:00Z';
const report: MessageReport = {
  id: '22222222-3333-4444-8555-666666666666',
  reporter: { id: 'reporter', name: 'Ana Ruiz' },
  about: { id: 'about', name: null },
  at,
  lines: [
    { byReporter: true, text: 'Hello', at },
    { byReporter: false, text: 'Bad words', at },
  ],
};
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
function answer(name: string) {
  const dialog = screen.getByRole('alertdialog');
  fireEvent.click(within(dialog).getByRole('button', { name }));
  return dialog.textContent;
}

describe('the switch', () => {
  const turn = () => fireEvent.click(screen.getByRole('switch'));

  it('says before it is on that admins see only what is reported', async () => {
    vi.mocked(turnMessages).mockResolvedValue('saved');
    renderInTheme(<OnOff settings={{ enabled: false, version: 3, reports: 0 }} />);
    turn();
    const said = answer('Turn on');
    expect(said).toContain('Everybody is on from the start');
    expect(said).toContain('People in a course can find each other’s names.');
    expect(said).toContain('You only see a message that somebody reports.');
    await waitFor(() => expect(turnMessages).toHaveBeenCalledWith({ enabled: true, version: 3 }));
  });

  it('says so when another admin was first', async () => {
    vi.mocked(turnMessages).mockResolvedValue('conflict');
    renderInTheme(<OnOff settings={{ enabled: true, version: 3, reports: 0 }} />);
    turn();
    expect(answer('Turn off')).toContain('They are kept');
    expect((await screen.findByRole('alert')).textContent).toContain('Another admin changed this');
    expect(screen.getByRole('switch').hasAttribute('disabled')).toBe(true);
  });
});

describe('what was reported', () => {
  it('shows the lines, the reported one marked, and can be closed', async () => {
    vi.mocked(closeReport).mockResolvedValue('saved');
    const { container } = renderInTheme(<Reports reports={[report]} enabled />);
    expect(container.querySelector('[data-reported="true"]')?.textContent).toContain('Bad words');
    expect(screen.getByRole('link', { name: 'Someone' }).getAttribute('href')).toBe(
      '/admin/people/about',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Close report' }));
    answer('Close report');
    await waitFor(() => expect(closeReport).toHaveBeenCalledWith(report.id));
  });

  it('is still shown after messages were turned off, and is nothing when nobody waits', () => {
    const { container, rerender } = renderInTheme(<Reports reports={[report]} enabled={false} />);
    expect(screen.getByText('Bad words')).toBeTruthy();
    rerender(<Reports reports={[]} enabled={false} />);
    expect(container.textContent).toBe('');
  });
});
