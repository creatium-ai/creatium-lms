import { cleanup, createEvent, fireEvent, screen, waitFor } from '@testing-library/react';
import type { MouseEvent } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../test/render';
import { NO_CONNECTION, NoConnection } from '../NoConnection';

const opened = vi.fn();
const ask = vi.fn();

/** What a link of Next does: it leaves a press alone that something else already took. */
const follow = (event: MouseEvent) => {
  if (!event.defaultPrevented) {
    opened(event.currentTarget.getAttribute('href'));
  }
  event.preventDefault();
};

const show = () =>
  renderInTheme(
    <>
      <NoConnection />
      <a href="/courses/1/items/2" onClick={follow}>
        <span>Next lesson</span>
      </a>
      <a href="#outcomes" onClick={follow}>
        In this page
      </a>
      <a href="https://example.org/guide" onClick={follow}>
        Elsewhere
      </a>
      <a href="/files/guide.pdf" target="_blank" onClick={follow}>
        New tab
      </a>
      <a href="/files/guide.pdf" download onClick={follow}>
        File
      </a>
    </>,
  );
const network = (isOn: boolean) => vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(isOn);
const press = (name: string) => fireEvent.click(screen.getByText(name));
const dialog = () => screen.queryByRole('alertdialog');

beforeEach(() => {
  vi.stubGlobal('fetch', ask);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  opened.mockReset();
  ask.mockReset();
});

describe('a link pressed without a connection', () => {
  it('leaves the learner where they are, and says why', () => {
    network(false);
    show();
    press('Next lesson');
    expect(opened).not.toHaveBeenCalled();
    expect(dialog()?.textContent).toContain(NO_CONNECTION.title);
    expect(dialog()?.textContent).toContain(NO_CONNECTION.body);
  });

  it('opens on another try once the server answers', async () => {
    network(false);
    ask.mockResolvedValue(new Response());
    show();
    press('Next lesson');
    press(NO_CONNECTION.retry);
    await waitFor(() => expect(opened).toHaveBeenCalledExactlyOnceWith('/courses/1/items/2'));
    await waitFor(() => expect(dialog()).toBeNull());
  });

  it('says so when there is still none, and starts afresh the next time', async () => {
    network(false);
    ask.mockRejectedValue(new TypeError('Failed to fetch'));
    show();
    press('Next lesson');
    press(NO_CONNECTION.retry);
    expect(await screen.findByText(NO_CONNECTION.still)).toBeTruthy();
    expect(opened).not.toHaveBeenCalled();
    press(NO_CONNECTION.stay);
    await waitFor(() => expect(dialog()).toBeNull());
    press('Next lesson');
    expect(screen.getByText(NO_CONNECTION.body)).toBeTruthy();
  });

  it.each(['In this page', 'Elsewhere', 'New tab', 'File'])(
    'is left alone when it does not replace this page: %s',
    (name) => {
      network(false);
      show();
      press(name);
      expect(opened).toHaveBeenCalledOnce();
      expect(dialog()).toBeNull();
    },
  );

  it('is left alone when it is opened in a new tab with a key', () => {
    network(false);
    show();
    const link = screen.getByText('Next lesson');
    fireEvent(link, createEvent.click(link, { ctrlKey: true }));
    expect(opened).toHaveBeenCalledOnce();
    expect(dialog()).toBeNull();
  });
});

describe('a link pressed with a connection', () => {
  it('opens as ever', () => {
    network(true);
    show();
    press('Next lesson');
    expect(opened).toHaveBeenCalledOnce();
    expect(dialog()).toBeNull();
  });
});
