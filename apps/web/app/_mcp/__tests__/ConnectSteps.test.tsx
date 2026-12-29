import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../test/render';
import { ConnectSteps, type ConnectStepsProps } from '../ConnectSteps';

const URL = 'https://learn.example.org/mcp';
const EXAMPLE = 'Make lesson 2 of “Onboarding” shorter';
const show = (changes: Partial<ConnectStepsProps> = {}) =>
  renderInTheme(
    <ConnectSteps url={URL} assistants={['claude', 'chatgpt']} example={EXAMPLE} {...changes} />,
  );
const steps = () => screen.getAllByRole('listitem');
const button = (name: string) => screen.getByRole('button', { name });
const copyWith = (writeText: (text: string) => Promise<void>) =>
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the steps that connect an assistant', () => {
  it('are three: the link, signing in, and asking', () => {
    show();
    const said = steps().map((step) => step.textContent);
    expect(said).toHaveLength(3);
    expect(said[0]).toContain('Copy the link');
    expect(said[0]).toContain(
      'Add it once under custom connectors in your ChatGPT or Claude account.',
    );
    expect(said[0]).toContain(URL);
    expect(said[1]).toBe('2Sign in with your own accountIt can do only what you may do here.');
    expect(said[2]).toContain('Ask for a changeFor example:');
    expect(said[2]).toContain(EXAMPLE);
  });

  it.each([
    ['claude', 'in your Claude account', 'ChatGPT'],
    ['chatgpt', 'in your ChatGPT account', 'Claude'],
  ] as const)('name only %s where the other one is off', (assistant, said, other) => {
    show({ assistants: [assistant] });
    expect(steps()[0]?.textContent).toContain(said);
    expect(screen.queryByText(new RegExp(other))).toBeNull();
  });

  it.each([
    ['Copy link', URL, 0],
    ['Copy', EXAMPLE, 2],
  ] as const)('copy with "%s", and say so to a screen reader', async (name, text, at) => {
    const writeText = vi.fn(() => Promise.resolve());
    copyWith(writeText);
    show();
    fireEvent.click(button(name));
    const step = within(steps()[at] as HTMLElement);
    await waitFor(() => expect(step.getByRole('status').textContent).toBe('Copied'));
    expect(writeText).toHaveBeenCalledWith(text);
  });

  it.each([
    ['Copy link', 'Select the link and copy it manually.'],
    ['Copy', 'Select the text and copy it manually.'],
  ])('say what to do when "%s" is not allowed to copy', async (name, said) => {
    copyWith(() => Promise.reject(new Error('not allowed')));
    show();
    fireEvent.click(button(name));
    expect((await screen.findByRole('alert')).textContent).toBe(said);
  });
});
