import { MakerProvider } from '@open-lms/maker-ui';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { ThemeField } from '../ThemeField';

const THEMES = [
  { id: 'paper', name: 'Paper', picture: null },
  { id: 'studio', name: 'Room', picture: null },
] as const;
const field = (onChange: () => void) => (
  <ThemeField themes={THEMES} value="paper" live="paper" onChange={onChange} />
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
