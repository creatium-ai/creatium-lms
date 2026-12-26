import { MakerProvider } from '@open-lms/maker-ui';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { STANDARD_LOOK } from '../../../../../_brand/palette';
import { THEME_LINES } from '../copy';
import { ThemeField } from '../ThemeField';

const THEMES = [
  { id: 'paper', name: 'Paper', picture: null },
  { id: 'studio', name: 'Room', picture: null },
  { id: 'atlas', name: 'Atlas', picture: null },
] as const;
const field = (onChange: () => void, mainColor = STANDARD_LOOK.mainColor) => (
  <ThemeField
    themes={THEMES}
    look={{ ...STANDARD_LOOK, mainColor }}
    value="paper"
    live="paper"
    onChange={onChange}
  />
);

afterEach(() => {
  cleanup();
  document.body.replaceChildren();
});

// While a page opens, the copy the server sent can still be there, hidden, beside the live one.
it('takes a click while the copy of the server is still on the page', () => {
  const fromServer = document.createElement('div');
  fromServer.hidden = true;
  fromServer.innerHTML = renderToString(<MakerProvider>{field(vi.fn())}</MakerProvider>);
  document.body.append(fromServer);
  const onError = vi.fn((event: ErrorEvent) => event.preventDefault());
  window.addEventListener('error', onError);
  const onChange = vi.fn();
  renderInTheme(field(onChange));

  fireEvent.click(screen.getByRole('radio', { name: 'Room' }));
  window.removeEventListener('error', onError);
  expect(onChange).toHaveBeenCalledExactlyOnceWith('studio');
  expect(onError.mock.calls.map(([event]) => event.message)).toEqual([]);
});

it.each(THEMES)('says in one line what $name is like, also to a screen reader', ({ id, name }) => {
  renderInTheme(field(vi.fn()));
  const line = screen.getByRole('radio', { name }).getAttribute('aria-describedby') ?? '';
  expect(document.getElementById(line)?.textContent).toBe(THEME_LINES[id]);
});

const picturesOf = (name: string) =>
  screen.getByRole('radio', { name }).closest('label')?.querySelectorAll('image') ?? [];

it.each([
  { name: 'Paper', layers: 4 },
  { name: 'Atlas', layers: 3 },
  { name: 'Room', layers: 1 },
])('draws $name in the chosen color, over its own picture', ({ name, layers }) => {
  renderInTheme(field(vi.fn(), '#7A1F2B'));
  const [own, ...colored] = picturesOf(name);
  expect(own?.hasAttribute('filter')).toBe(false);
  expect(colored).toHaveLength(layers);
  for (const layer of colored) {
    const filter = /^url\(#(.+)\)$/.exec(layer.getAttribute('filter') ?? '')?.[1] ?? '';
    expect(document.getElementById(filter)?.querySelector('feColorMatrix')).toBeTruthy();
    // Photos of people, and the room around the glass, keep their own colors.
    expect(layer.parentElement?.getAttribute('clip-path')).toMatch(/^url\(#.+\)$/);
  }
});

it('leaves the pictures alone in the standard look', () => {
  renderInTheme(field(vi.fn()));
  for (const { name } of THEMES) {
    expect(picturesOf(name)).toHaveLength(1);
  }
});
