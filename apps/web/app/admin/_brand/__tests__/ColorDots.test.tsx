import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../test/render';
import { STANDARD_LOOK } from '../../../_brand/palette';
import { ColorDots } from '../ColorDots';
import { useLogoColors } from '../use-logo-colors';

vi.mock('../use-logo-colors', () => ({ useLogoColors: vi.fn() }));

const TEAL = STANDARD_LOOK.mainColor;
const DARKER = 'Made a little darker so text is easy to read.';
let phone = false;

function Dots({ start, named }: { start: string; named?: boolean }) {
  const [color, setColor] = useState(start);
  return (
    <>
      <p id="name">Color</p>
      <ColorDots labelledBy="name" value={color} logo={null} named={named} onChange={setColor} />
      <output>{color}</output>
    </>
  );
}

async function open(start: string = TEAL) {
  renderInTheme(<Dots start={start} />);
  const plus = screen.getByRole('button', { name: /^Your own color/ });
  await userEvent.click(plus);
  const card = await screen.findByRole('dialog', { name: 'Your own color' });
  return { plus, card };
}
const chosen = () => document.querySelector('output')?.textContent;
const code = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Color code' });
const type = (value: string) => fireEvent.change(code(), { target: { value } });
const done = () => userEvent.click(screen.getByRole('button', { name: 'Done' }));
const isClosed = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

beforeEach(() => {
  phone = false;
  vi.mocked(useLogoColors).mockReturnValue([]);
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('max-width: 859.95px') && phone,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it.each([
  ['#7a1', '#77AA11'],
  ['7a1', '#77AA11'],
  ['#7a1f2b', '#7A1F2B'],
  ['7A1F2B', '#7A1F2B'],
  ['  # 7A 1F 2B ', '#7A1F2B'],
])('takes the code %j, and the "+" becomes that color', async (typed, color) => {
  await open();
  type(typed);
  await done();
  await isClosed();
  expect(chosen()).toBe(color);
  await userEvent.click(screen.getByRole('button', { name: `Your own color, ${color}` }));
  expect(code().value).toBe(color);
});

it('does not close on a code that is no color, and says what one looks like', async () => {
  await open();
  await userEvent.click(code());
  type('blue');
  await done();
  expect(code().getAttribute('aria-invalid')).toBe('true');
  expect(screen.getByText('Use a code like #1A2B3C.')).toBeTruthy();
  expect(code()).toBe(document.activeElement);
  expect(chosen()).toBe(TEAL);
});

it('moves in the square and the bar with the arrow keys, by name and value', async () => {
  await open('#7A1F2B');
  const shade = screen.getByRole('slider', { name: 'Shade and brightness' });
  expect(shade.getAttribute('aria-valuetext')).toBe('#7A1F2B');
  shade.focus();
  await userEvent.keyboard('{ArrowUp}');
  const lighter = chosen();
  expect(lighter).not.toBe('#7A1F2B');
  const hue = screen.getByRole('slider', { name: 'Hue' });
  const before = Number(hue.getAttribute('aria-valuenow'));
  hue.focus();
  await userEvent.keyboard('{ArrowRight}');
  expect(Number(hue.getAttribute('aria-valuenow'))).not.toBe(before);
  expect(chosen()).not.toBe(lighter);
});

it('puts back the old color with Escape, and the focus on its button', async () => {
  const { plus } = await open();
  type('#7A1F2B');
  expect(chosen()).toBe('#7A1F2B');
  await userEvent.keyboard('{Escape}');
  await isClosed();
  expect(chosen()).toBe(TEAL);
  expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Teal' }).checked).toBe(true);
  expect(plus).toBe(document.activeElement);
});

it.each([
  ['#FFF59D', true],
  ['#FFFFFF', true],
  ['#000000', false],
  ['#12060A', false],
])('shows the real button, and says when %s had to be darker (%s)', async (color, darker) => {
  await open(color);
  const sample = screen.getByText('Button');
  const { backgroundColor } = getComputedStyle(sample);
  // Only a picture of one: there is one button to press here.
  expect(within(screen.getByRole('dialog')).getAllByRole('button')).toHaveLength(1);
  expect(backgroundColor === 'rgb(255, 255, 255)').toBe(false);
  expect(screen.queryByText(DARKER) !== null).toBe(darker);
});

it('offers the colors of the logo, when it has any', async () => {
  await open();
  expect(screen.queryByRole('radiogroup', { name: 'From your logo' })).toBeNull();
  cleanup();
  vi.mocked(useLogoColors).mockReturnValue(['#7A1F2B', '#D9A73E']);
  await open();
  await userEvent.click(screen.getByRole('radio', { name: '#7A1F2B' }));
  expect(chosen()).toBe('#7A1F2B');
});

it('lies along the bottom on a phone, with the same controls', async () => {
  phone = true;
  const { card } = await open();
  expect(getComputedStyle(card).bottom).toMatch(/^0/);
  expect(screen.getAllByRole('slider')).toHaveLength(2);
  type('#7A1F2B');
  await done();
  await isClosed();
  expect(chosen()).toBe('#7A1F2B');
});

it('says the name of each color where a page has room for it', async () => {
  renderInTheme(<Dots start={TEAL} />);
  expect(screen.queryByText('Teal')).toBeNull();
  cleanup();
  renderInTheme(<Dots start={TEAL} named />);
  await userEvent.click(screen.getByText('Black'));
  expect(chosen()).toBe('#1D2424');
  // The name is said once: by the dot itself.
  expect(screen.getByRole('radio', { name: 'Black' })).toBeTruthy();
  expect(screen.getByText('Black').getAttribute('aria-hidden')).toBe('true');
});
