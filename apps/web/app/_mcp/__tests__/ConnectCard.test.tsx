import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../test/render';
import { ConnectCard, type ConnectCardProps } from '../ConnectCard';

const URL = 'https://learn.example.org/mcp';
const show = (changes: Partial<ConnectCardProps> = {}) =>
  renderInTheme(
    <ConnectCard view="own" url={URL} assistants={['claude', 'chatgpt']} {...changes} />,
  );
const steps = () => screen.getAllByRole('listitem').map((step) => step.textContent);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the card that connects an assistant', () => {
  it('has the link once, over the three steps', () => {
    show();
    expect(screen.getByRole('heading', { name: 'Connect once' })).toBeTruthy();
    expect(screen.getAllByText(URL)).toHaveLength(1);
    expect(screen.getAllByRole('button').map((one) => one.textContent)).toEqual(['Copy link']);
    expect(steps()).toEqual([
      '1Copy the linkAdd it once under custom connectors in your ChatGPT or Claude account.',
      '2Sign inWith your own account.',
      '3Ask“Which of my courses are unfinished?”',
    ]);
  });

  it('says for a company that everyone uses the same link', () => {
    show({ view: 'company' });
    expect(screen.getByRole('heading', { name: 'Connect Claude or ChatGPT' })).toBeTruthy();
    expect(screen.getByText(/^One link for everyone\./)).toBeTruthy();
  });

  it('names only the assistant that is on', () => {
    show({ view: 'company', assistants: ['chatgpt'] });
    expect(screen.getByRole('heading', { name: 'Connect ChatGPT' })).toBeTruthy();
    expect(screen.queryByText(/Claude/)).toBeNull();
  });

  it.each([
    [['learning'], 'Which of my courses are unfinished?'],
    [['learning', 'courses'], 'Which of my courses are still drafts?'],
    [['learning', 'courses', 'people'], 'Who is in my team?'],
    [['learning', 'people', 'progress'], 'Who is late in my team?'],
  ] as const)('with the tools for %j suggests a question they can answer', (ids, asked) => {
    show({ groups: ids.map((id) => ({ id })) });
    expect(steps()[2]).toBe(`3Ask“${asked}”`);
  });

  it('suggests nothing to ask while every group is off', () => {
    show({ groups: [] });
    expect(steps()).toHaveLength(2);
    expect(screen.queryByText('Ask')).toBeNull();
  });

  it('says what to do when the browser does not let the page copy', async () => {
    const writeText = () => Promise.reject(new Error('not allowed'));
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Select the link and copy it manually.',
    );
  });
});
