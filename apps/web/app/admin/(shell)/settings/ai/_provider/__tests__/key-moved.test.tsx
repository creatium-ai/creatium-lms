import type { AiProviderSettings, AiProviderState } from '@open-lms/contracts';
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../../test/render';
import { aiProviderAction } from '../actions';
import { ProviderSection } from '../ProviderSection';

vi.mock('../actions', () => ({ aiProviderAction: vi.fn() }));
const action = vi.mocked(aiProviderAction);

const MINE = 'test-key-0003';
const FIRST = '2026-12-19T20:00:00.000Z';
const LATER = '2026-12-20T09:30:00.123Z';
const azure = (changes: Partial<AiProviderState> = {}): AiProviderSettings => ({
  status: 'ready',
  inUse: 'azure_openai',
  providers: [
    {
      provider: 'azure_openai',
      model: 'first',
      endpoint: 'https://old.openai.azure.com',
      key: { lastFour: '0001', changedAt: FIRST, changedBy: 'Asha Rao', unreadable: false },
      ...changes,
    },
  ],
});
const noKey = azure({ model: '', endpoint: null, key: null });
const replaced = azure({
  model: 'second',
  endpoint: 'https://new.openai.azure.com',
  key: { lastFour: '0002', changedAt: LATER, changedBy: 'Asha Rao', unreadable: false },
});
const CHANGED = /^What is saved here was changed after you opened this page\. It may have been you/;

const show = (view: AiProviderSettings) => renderInTheme(<ProviderSection view={view} />);
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const value = (label: string) => screen.getByLabelText<HTMLInputElement>(label).value;
const type = async (label: string, text: string) => {
  await userEvent.clear(screen.getByLabelText(label));
  await userEvent.type(screen.getByLabelText(label), text);
};

beforeEach(() => {
  action.mockReset();
});
afterEach(cleanup);

describe('a save from a page that was open while the key was replaced', () => {
  beforeEach(() => {
    action.mockResolvedValueOnce({ kind: 'moved', what: 'save', settings: replaced });
  });

  it('shows what is there now, keeps the typed key, and leaves the choice to the person', async () => {
    show(azure());
    await press('Replace');
    await type('New API key', MINE);
    await press('Save');

    const told = (await screen.findByRole('alert')).textContent ?? '';
    expect(told).toMatch(CHANGED);
    expect(told).toContain('Nothing was saved');
    expect(told).not.toMatch(/admin|someone|same/i);
    expect(screen.getByText('Saved, ends in 0002')).toBeTruthy();
    expect(value('New API key')).toBe(MINE);
    expect([value('Azure endpoint'), value('Deployment name')]).toEqual([
      'https://new.openai.azure.com',
      'second',
    ]);

    action.mockResolvedValueOnce({ kind: 'saved', settings: replaced });
    await press('Save');
    expect(action).toHaveBeenLastCalledWith({
      do: 'save',
      provider: 'azure_openai',
      body: {
        model: 'second',
        endpoint: 'https://new.openai.azure.com',
        key: MINE,
        seenChangedAt: LATER,
      },
    });
  });

  it('keeps a model that was typed', async () => {
    show(azure());
    await type('Deployment name', 'mine');
    await press('Save');
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect([value('Azure endpoint'), value('Deployment name')]).toEqual([
      'https://new.openai.azure.com',
      'mine',
    ]);
    expect(screen.queryByLabelText('New API key')).toBeNull();
  });

  it('keeps the field of a first key open when there is one by now', async () => {
    show(noKey);
    await type('API key', MINE);
    await press('Save');
    expect(await screen.findByText('Saved, ends in 0002')).toBeTruthy();
    expect(value('New API key')).toBe(MINE);
  });
});

it('keeps a key that is not the one the question was about, and shows it', async () => {
  action.mockResolvedValue({ kind: 'moved', what: 'remove', settings: replaced });
  show(azure());
  await press('Remove key');
  const question = within(screen.getByRole('alertdialog'));
  await userEvent.click(question.getByRole('button', { name: 'Remove key' }));
  const told = (await screen.findByRole('alert')).textContent ?? '';
  expect(told).toMatch(CHANGED);
  expect(told).toContain('It was not removed');
  expect(screen.getByText('Saved, ends in 0002')).toBeTruthy();
});

it('checks nothing with a page that is out of date', async () => {
  action.mockResolvedValue({ kind: 'moved', what: 'check', settings: replaced });
  show(azure());
  await press('Check key');
  expect((await screen.findByRole('alert')).textContent).toMatch(/Nothing was checked/);
});
