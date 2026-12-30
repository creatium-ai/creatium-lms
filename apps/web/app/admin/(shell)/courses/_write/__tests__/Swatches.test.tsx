import { PageColor } from '@open-lms/contracts';
import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { Swatches } from '../Swatches';
import { WRITE_COPY as C } from '../write-copy';

afterEach(cleanup);

const isOn = (name: string) =>
  screen.getByRole('button', { name }).getAttribute('aria-pressed') === 'true';
const own = () => screen.getByLabelText(C.ownColor, { selector: 'input' }).closest('label')!;

it.each(['color', 'highlight'] as const)(
  'offers more colors as a %s, which a page takes and shows as chosen',
  async (kind) => {
    for (const name of ['Red', 'Green', 'Blue', 'Purple']) {
      const choose = vi.fn<(color: PageColor | null) => void>();
      renderInTheme(<Swatches kind={kind} now={null} choose={choose} />);
      expect(isOn(name)).toBe(false);
      await userEvent.click(screen.getByRole('button', { name }));
      const color = PageColor.parse(choose.mock.calls[0]?.[0]);
      cleanup();
      renderInTheme(<Swatches kind={kind} now={color} choose={choose} />);
      expect(isOn(name)).toBe(true);
      expect(own().hasAttribute('data-on')).toBe(false);
      cleanup();
    }
  },
);

it('still marks a color of the author as their own', () => {
  renderInTheme(<Swatches kind="color" now="#123456" choose={vi.fn()} />);
  expect(own().hasAttribute('data-on')).toBe(true);
  expect(isOn('Red')).toBe(false);
});
