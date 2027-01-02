import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../../test/render';
import type { AiCoachView } from '../../../../../../_api/ai-coach';
import { shrink } from '../../../../brand/_screen/shrink';
import { whyNot } from '../../../../brand/_screen/why-not';
import { changeCoachAction, changeCoachPictureAction } from '../actions';
import { AiCoachScreen } from '../AiCoachScreen';
import type { InstallCoach } from '../AiCoachFields';
import { COPY } from '../copy';

vi.mock('../../../../brand/_screen/shrink', () => ({ shrink: vi.fn() }));
vi.mock('../../../../brand/_screen/why-not', () => ({ whyNot: vi.fn() }));
vi.mock('../actions', () => ({ changeCoachAction: vi.fn(), changeCoachPictureAction: vi.fn() }));
vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../../test/next-navigation')).navigationMock,
);

const ENTRY = {
  key: 'ai-coach',
  label: 'AI coach',
  path: '/admin/settings/ai-coach',
  icon: 'chat',
  summary: 'The coach your people see.',
} as const;
const NONE: AiCoachView = {
  isOn: true,
  remembers: true,
  name: null,
  url: null,
  picture: null,
  version: null,
};
const INSTALL: InstallCoach = { name: 'Coach', picture: null, url: null };
const LINK = 'https://coach.example.org/i/1';

const show = (current: Partial<AiCoachView> = {}, install: Partial<InstallCoach> = {}) =>
  renderInTheme(
    <AiCoachScreen
      entry={ENTRY as never}
      current={{ ...NONE, ...current }}
      install={{ ...INSTALL, ...install }}
    />,
  );
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('open', vi.fn());
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the AI coach page', () => {
  it('saves only what changed, and says when learners see it', async () => {
    show();
    expect(button(COPY.save).disabled).toBe(true);
    type(COPY.name, ' Ada ');
    type(COPY.link, LINK);
    const coach = { name: 'Ada', url: LINK };
    vi.mocked(changeCoachAction).mockResolvedValue({ kind: 'done', coach: { ...NONE, ...coach } });
    fireEvent.click(button(COPY.save));
    expect(await screen.findByText(COPY.saved)).toBeTruthy();
    expect(changeCoachAction).toHaveBeenCalledWith(coach);
    expect(changeCoachPictureAction).not.toHaveBeenCalled();
    await waitFor(() => expect(button(COPY.save).disabled).toBe(true));
  });

  it('shows what a colleague changed meanwhile, and does not undo it with the next save', async () => {
    show({ name: 'Ada', url: LINK });
    type(COPY.name, 'Bea');
    const off = { ...NONE, isOn: false, name: 'Bea', url: LINK };
    vi.mocked(changeCoachAction).mockResolvedValue({ kind: 'done', coach: off });
    fireEvent.click(button(COPY.save));
    expect(await screen.findByText(COPY.saved)).toBeTruthy();
    expect(screen.getByRole('switch', { name: COPY.show }).getAttribute('aria-checked')).toBe(
      'false',
    );
    expect(button(COPY.save).disabled).toBe(true);
    type(COPY.name, 'Cleo');
    fireEvent.click(button(COPY.save));
    await waitFor(() => expect(changeCoachAction).toHaveBeenLastCalledWith({ name: 'Cleo' }));
  });

  it('switches the coach off', async () => {
    show({ name: 'Ada', url: LINK });
    fireEvent.click(screen.getByRole('switch', { name: COPY.show }));
    vi.mocked(changeCoachAction).mockResolvedValue({ kind: 'refused' });
    fireEvent.click(button(COPY.save));
    expect(await screen.findByText(/^Your account may not change this/)).toBeTruthy();
    expect(changeCoachAction).toHaveBeenCalledWith({ isOn: false });
    expect(button(COPY.save).disabled).toBe(false);
  });

  it('can be switched on again after a save without an answer, which may have switched it off', async () => {
    show({ name: 'Ada', url: LINK });
    const toggle = screen.getByRole('switch', { name: COPY.show });
    vi.mocked(changeCoachAction).mockResolvedValue({ kind: 'unreachable' });
    fireEvent.click(toggle);
    fireEvent.click(button(COPY.save));
    await waitFor(() => expect(toggle).toHaveProperty('disabled', false));
    fireEvent.click(toggle);
    expect(button(COPY.save).disabled).toBe(false);

    const coach = { ...NONE, name: 'Ada', url: LINK };
    vi.mocked(changeCoachAction).mockResolvedValue({ kind: 'done', coach });
    fireEvent.click(button(COPY.save));
    expect(await screen.findByText(COPY.saved)).toBeTruthy();
    expect(changeCoachAction).toHaveBeenLastCalledWith({ isOn: true });
    await waitFor(() => expect(button(COPY.save).disabled).toBe(true));
  });

  it('takes a picture away again that a save without an answer may have stored', async () => {
    vi.mocked(shrink).mockResolvedValue({ contentType: 'image/png', data: 'AAAA' });
    show();
    const file = new File(['x'], 'ada.png', { type: 'image/png' });
    fireEvent.change(document.querySelector('input[type=file]')!, { target: { files: [file] } });
    await waitFor(() => expect(button(COPY.save).disabled).toBe(false));
    vi.mocked(changeCoachPictureAction).mockRejectedValue(new Error('offline'));
    fireEvent.click(button(COPY.save));
    await waitFor(() => expect(button(COPY.removePicture)).toHaveProperty('disabled', false));
    fireEvent.click(button(COPY.removePicture));
    vi.mocked(changeCoachPictureAction).mockResolvedValue({ kind: 'done', coach: NONE });
    fireEvent.click(button(COPY.save));
    expect(await screen.findByText(COPY.saved)).toBeTruthy();
    expect(changeCoachPictureAction).toHaveBeenLastCalledWith(null, null);
  });

  it('switches off what coaches remember, and nothing else', async () => {
    show();
    vi.mocked(changeCoachAction).mockResolvedValue({ kind: 'refused' });
    fireEvent.click(screen.getByRole('checkbox', { name: COPY.remembers }));
    fireEvent.click(button(COPY.save));
    await screen.findByText(/^Your account may not change this/);
    const sent = { remembers: false };
    expect(changeCoachAction).toHaveBeenCalledWith(sent);
  });

  it.each(['http://coach.example.org', 'javascript:alert(1)', 'coach'])(
    'neither saves nor opens the link "%s"',
    (link) => {
      show();
      type(COPY.link, link);
      expect(screen.getByText(COPY.badLink)).toBeTruthy();
      expect(button(COPY.save).disabled).toBe(true);
      expect(button(COPY.tryIt).disabled).toBe(true);
    },
  );

  it('tries the link that is typed, else the one of the install', () => {
    show({}, { url: 'https://install.example.org/' });
    fireEvent.click(button(COPY.tryIt));
    expect(window.open).toHaveBeenLastCalledWith(
      'https://install.example.org/',
      '_blank',
      'noopener,noreferrer',
    );
    type(COPY.link, LINK);
    fireEvent.click(button(COPY.tryIt));
    expect(window.open).toHaveBeenLastCalledWith(LINK, '_blank', 'noopener,noreferrer');
  });

  it.each(['unreadable', 'tooLarge'] as const)(
    'says why a file could not be used: %s',
    async (why) => {
      vi.mocked(shrink).mockResolvedValue(null);
      vi.mocked(whyNot).mockResolvedValue(why);
      show();
      const file = new File(['x'], 'ada.png', { type: 'image/png' });
      fireEvent.change(document.querySelector('input[type=file]')!, { target: { files: [file] } });
      expect(await screen.findByText(COPY[why])).toBeTruthy();
      expect(button(COPY.save).disabled).toBe(true);
    },
  );

  it('takes the picture away', async () => {
    show({ picture: '/learner-api/me/coach-picture?v=1', version: '1' });
    fireEvent.click(button(COPY.removePicture));
    expect(screen.queryByRole('img', { name: 'Coach' })).toBeNull();
    vi.mocked(changeCoachPictureAction).mockResolvedValue({ kind: 'done', coach: NONE });
    fireEvent.click(button(COPY.save));
    expect(await screen.findByText(COPY.saved)).toBeTruthy();
    expect(changeCoachPictureAction).toHaveBeenCalledWith(null, '1');
  });
});
