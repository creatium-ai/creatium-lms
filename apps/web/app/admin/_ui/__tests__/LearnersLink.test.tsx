import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../test/render';
import { LearnersLink } from '../LearnersLink';

const LINK = 'https://learn.example.org/acme';
const copyWith = (writeText: () => Promise<void>) =>
  vi.stubGlobal('navigator', { ...window.navigator, clipboard: { writeText } });
const press = () => fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the link for learners on Home', () => {
  it('shows the address without its scheme and copies all of it', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    copyWith(writeText);
    renderInTheme(<LearnersLink link={LINK} />);
    expect(screen.getByText('learn.example.org/acme')).toBeTruthy();
    press();
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeTruthy();
    expect(writeText).toHaveBeenCalledWith(LINK);
  });

  it('opens the learner home in a new tab, not the address that leads an admin back', () => {
    renderInTheme(<LearnersLink link={LINK} />);
    const address = screen.getByRole('link', { name: 'learn.example.org/acme' });
    expect(address.getAttribute('href')).toBe('/learner');
    expect(address.getAttribute('target')).toBe('_blank');
  });

  it('says the whole link when the browser will not copy', async () => {
    copyWith(() => Promise.reject(new Error('no')));
    renderInTheme(<LearnersLink link={LINK} />);
    press();
    expect((await screen.findByText(/could not copy/)).textContent).toContain(LINK);
  });
});
