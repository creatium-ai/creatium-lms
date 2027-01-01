import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import type { BrandLook } from '@open-lms/contracts';
import { STANDARD_LOOK } from '../palette';
import { ShownLookScope, useShowLook, useShownLook } from '../ShownLook';

const RED = { mainColor: '#AA1122', accentColor: '#D9A73E' };
const BLUE = { mainColor: '#1122AA', accentColor: '#D9A73E' };

function Editor({ look }: { look: BrandLook | null }) {
  useShowLook(look);
  return null;
}
const Around = ({ saved = null }: { saved?: BrandLook | null }) => (
  <i>{useShownLook(saved)?.mainColor ?? 'saved'}</i>
);
const page = (saved: BrandLook | null, chosen?: BrandLook | null) => (
  <ShownLookScope look={saved}>
    {(look) => (
      <>
        <b>{look?.mainColor ?? 'saved'}</b>
        <Around />
        {chosen === undefined ? null : <Editor look={chosen} />}
      </>
    )}
  </ShownLookScope>
);
const shown = () => [...document.querySelectorAll('b, i')].map((one) => one.textContent);

afterEach(cleanup);

it('draws everything around the page in the color picked there, before it is saved', async () => {
  const { rerender } = render(page(null, null));
  expect(shown()).toEqual(['saved', 'saved']);
  await act(async () => rerender(page(null, RED)));
  expect(shown()).toEqual([RED.mainColor, RED.mainColor]);
  await act(async () => rerender(page(null, BLUE)));
  expect(shown()).toEqual([BLUE.mainColor, BLUE.mainColor]);
});

it('goes back to the saved colors once the page is left, or shows no others', async () => {
  const { rerender } = render(page(BLUE, RED));
  await act(async () => rerender(page(BLUE, null)));
  expect(shown()).toEqual([BLUE.mainColor, BLUE.mainColor]);
  await act(async () => rerender(page(BLUE, RED)));
  await act(async () => rerender(page(BLUE)));
  expect(shown()).toEqual([BLUE.mainColor, BLUE.mainColor]);
});

it('keeps the standard look of a company without colors', async () => {
  const { rerender } = render(page(null, null));
  await act(async () => rerender(page(null, STANDARD_LOOK)));
  expect(shown()).toEqual(['saved', 'saved']);
});

it('counts what is saved where no page can show others', () => {
  render(<Around saved={RED} />);
  expect(screen.getByText(RED.mainColor)).toBeTruthy();
});
