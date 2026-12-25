import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { subjectFor } from '../about';
import { askAction } from '../actions';
import { AskScreen } from '../AskScreen';
import { HelpScreen } from '../HelpScreen';
import { PaidScreen } from '../PaidScreen';

vi.mock('../actions', () => ({ askAction: vi.fn() }));

const OLD = { id: 'a', subject: 'Import people from a file', when: 'Dec 9', sent: true };
const NEW = { id: 'b', subject: 'A course will not open', when: 'Today', sent: true };
const EMAIL = 'asha@example.com';
const HELP = 'help@example.com';
const PAID = { price: '$10 a month', includes: ['Help setting up', 'Calls'] };
const box = (name: string) => screen.getByRole<HTMLInputElement>('textbox', { name });
const send = () => userEvent.click(screen.getByRole('button', { name: 'Send' }));

async function ask(): Promise<void> {
  renderInTheme(<AskScreen replyTo={EMAIL} requests={[OLD]} />);
  await userEvent.type(box('Subject'), NEW.subject);
  await userEvent.type(box('Message'), 'It stays white.');
  await send();
}

beforeEach(() => {
  vi.mocked(askAction).mockReset();
});
afterEach(cleanup);

describe('Get help', () => {
  it('leads to the form, and lists nothing until there is a request', () => {
    renderInTheme(<HelpScreen view={{ requests: [] }} />);
    const link = screen.getByRole('link', { name: 'Ask a question' });
    expect(link.getAttribute('href')).toBe('/admin/help/ask');
    expect(screen.queryByText('Your requests')).toBeNull();
  });

  it('shows paid support and its price only where it is offered', () => {
    renderInTheme(<HelpScreen view={{ paid: PAID, requests: [] }} />);
    expect(screen.getByRole('link', { name: 'Ask a question Free' })).toBeTruthy();
    const paid = screen.getByRole('link', { name: 'Paid support $10 a month' });
    expect(paid.getAttribute('href')).toBe('/admin/help/paid');
  });

  it('lists the requests, and marks one that was not sent', () => {
    renderInTheme(<HelpScreen view={{ requests: [{ ...NEW, sent: false }, OLD] }} />);
    const [first, second] = within(
      screen.getByRole('region', { name: 'Your requests' }),
    ).getAllByRole('listitem');
    expect(first?.textContent).toBe('A course will not openTodayNot sent');
    expect(second?.textContent).toBe('Import people from a fileDec 9');
  });

  it('shows the address to write to where there is no email', () => {
    renderInTheme(<HelpScreen view={{ writeTo: HELP, requests: [] }} />);
    expect(box('Write to').value).toBe(HELP);
    expect(screen.getByRole('button', { name: 'Copy' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Ask a question' })).toBeNull();
  });
});

describe('paid support', () => {
  it('says what it holds and costs, and opens the form', () => {
    renderInTheme(<PaidScreen paid={PAID} />);
    expect(screen.getAllByRole('listitem').map((line) => line.textContent)).toEqual(PAID.includes);
    expect(screen.getByText(PAID.price)).toBeTruthy();
    const talk = screen.getByRole('link', { name: 'Talk to us' });
    expect(talk.getAttribute('href')).toBe('/admin/help/ask?about=paid');
  });

  it('fills in the subject, which can still be changed', async () => {
    renderInTheme(<AskScreen replyTo={EMAIL} requests={[]} subject={subjectFor('paid')} />);
    expect(box('Subject').value).toBe('Paid support');
    await userEvent.type(box('Subject'), '?');
    expect(box('Subject').value).toBe('Paid support?');
  });

  it('takes no words from the address', () => {
    expect(subjectFor('Something else')).toBe('');
    expect(subjectFor(['paid', 'paid'])).toBe('');
  });
});

describe('asking a question', () => {
  it('asks for both fields first', async () => {
    renderInTheme(<AskScreen replyTo={EMAIL} requests={[]} />);
    await send();
    expect(screen.getByText('Add a subject.')).toBeTruthy();
    expect(screen.getByText('Add a message.')).toBeTruthy();
    expect(askAction).not.toHaveBeenCalled();
  });

  it('says it was sent, moves there, and puts it on top of the list', async () => {
    vi.mocked(askAction).mockResolvedValue({ kind: 'saved', request: NEW });
    await ask();
    const heading = await screen.findByRole('heading', { name: 'Question sent' });
    expect(document.activeElement).toBe(heading);
    expect(screen.getByText(EMAIL)).toBeTruthy();
    expect(screen.getAllByRole('listitem').map((row) => row.textContent)).toEqual([
      'A course will not openToday',
      'Import people from a fileDec 9',
    ]);
  });

  it('gives the address when it was kept and not sent', async () => {
    const request = { ...NEW, sent: false };
    vi.mocked(askAction).mockResolvedValue({ kind: 'saved', request, writeTo: HELP });
    await ask();
    expect(await screen.findByRole('heading', { name: 'Saved, but not sent' })).toBeTruthy();
    expect(box('Write to').value).toBe(HELP);
  });

  it('keeps what was typed when it fails', async () => {
    vi.mocked(askAction).mockRejectedValue(new Error('offline'));
    await ask();
    expect((await screen.findByRole('alert')).textContent).toContain('That did not work.');
    expect(box('Subject').value).toBe(NEW.subject);
  });
});
