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
    const copied = await screen.findByText('Copied', { selector: 'button span' });
    expect(copied.closest('button')).toBe(screen.getByRole('button', { name: 'Copy link' }));
    expect(screen.getByRole('status').textContent).toBe('Copied');
    expect(writeText).toHaveBeenCalledWith(LINK);
  });

  it('opens the learner home in a new tab, not the address that leads an admin back', () => {
    renderInTheme(<LearnersLink link={LINK} />);
    const address = screen.getByRole('link', { name: 'learn.example.org/acme' });
    expect(address.getAttribute('title')).toBe(LINK);
    expect(address.getAttribute('href')).toBe('/learner');
    expect(address.getAttribute('target')).toBe('_blank');
  });

  it('has the code for a phone where there is one', () => {
    const { rerender } = renderInTheme(<LearnersLink link={LINK} />);
    expect(screen.queryByText('On your phone')).toBeNull();
    rerender(<LearnersLink link={LINK} phoneCode={<svg role="img" />} />);
    expect(screen.getByText('On your phone')).toBeTruthy();
    expect(screen.getByRole('img')).toBeTruthy();
  });

  it('keeps a long address and Copy together, before Open', () => {
    const link = LINK + 'a'.repeat(200);
    renderInTheme(<LearnersLink link={link} />);
    const address = screen.getByTitle(link);
    const copy = screen.getByRole('button', { name: 'Copy link' });
    expect(copy.textContent).toBe('Copy');
    expect(address.nextElementSibling).toBe(copy);
    expect(address.parentElement?.nextElementSibling).toBe(
      screen.getByRole('link', { name: 'Open' }),
    );
    expect(getComputedStyle(address).textOverflow).toBe('ellipsis');
  });

  it('offers a separate Open action that opens the same learner home in a new tab', () => {
    renderInTheme(<LearnersLink link={LINK} />);
    const open = screen.getByRole('link', { name: 'Open' });
    expect(open.getAttribute('href')).toBe('/learner');
    expect(open.getAttribute('target')).toBe('_blank');
    expect(open.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('says the whole link when the browser will not copy', async () => {
    copyWith(() => Promise.reject(new Error('no')));
    renderInTheme(<LearnersLink link={LINK} />);
    press();
    expect((await screen.findByText(/could not copy/)).textContent).toContain(LINK);
  });
});
