import { act, cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { shrink } from '../../../brand/_screen/shrink';
import { COVER_COPY as C } from '../cover-copy';
import { CoverPicker, type CoverPickerProps } from '../CoverPicker';
import { choicesOf, defaultPictureOf } from '../picture';

vi.mock('../../../brand/_screen/shrink', () => ({ shrink: vi.fn() }));

vi.mock('../defaults', () => ({
  DEFAULT_PICTURES: [
    { name: 'two-people-plans', src: '/one.webp', shows: 'Photo one' },
    { name: 'desk-forest', src: '/two.webp', shows: 'Photo two' },
    { name: 'notebook-window', src: '/three.webp', shows: 'Photo three' },
    { name: 'team-table', src: '/four.webp', shows: 'Photo four' },
    { name: 'two-people-notes', src: '/five.webp', shows: 'Photo five' },
  ],
}));

const TITLE = 'Price talk';
const OWN = 'data:image/png;base64,AAAA';
const PICTURE = { contentType: 'image/png', data: 'AAAA' } as const;
const onPhoto = vi.fn();
const onUpload = vi.fn();
const PROPS: CoverPickerProps = { title: TITLE, photo: '', own: null, onPhoto, onUpload };

const show = (props: Partial<CoverPickerProps> = {}) =>
  renderInTheme(<CoverPicker {...PROPS} {...props} />);
const radios = () => screen.getAllByRole<HTMLInputElement>('radio');
const big = (container: HTMLElement) => container.querySelector('img')?.getAttribute('src');
const chooseFile = (container: HTMLElement) =>
  userEvent.upload(
    container.querySelector<HTMLInputElement>('input[type=file]') as HTMLInputElement,
    new File(['x'], 'me.png', { type: 'image/png' }),
  );

beforeEach(() => vi.clearAllMocks());
afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

describe('choosing the picture of a course', () => {
  it('is one group of four named choices, with the default chosen', () => {
    const { container } = show();
    expect(screen.getByRole('group', { name: C.title })).toBeTruthy();
    expect(radios().map(({ checked }) => checked)).toEqual([true, false, false, false]);
    expect(radios().every((radio) => (radio.getAttribute('aria-label') ?? '').length > 5)).toBe(
      true,
    );
    expect(big(container)).toBe(defaultPictureOf(TITLE));
  });

  it('takes one press, or an arrow key', async () => {
    show();
    const [, second, third] = choicesOf(TITLE, '');
    await userEvent.click(radios()[2] as HTMLInputElement);
    expect(onPhoto).toHaveBeenLastCalledWith(third?.name);
    radios()[0]?.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(onPhoto).toHaveBeenLastCalledWith(second?.name);
  });

  it('shows the chosen one big, and it stays there when the name changes', () => {
    vi.useFakeTimers();
    const [, second] = choicesOf(TITLE, '');
    const { container, rerender } = show({ photo: second?.name });
    const before = radios().map((radio) => radio.getAttribute('aria-label'));
    rerender(<CoverPicker {...PROPS} photo={second?.name ?? ''} title="Something else" />);
    act(() => vi.runAllTimers());
    expect(big(container)).toBe(second?.src);
    expect(radios().map((radio) => radio.getAttribute('aria-label'))).toEqual(before);
  });

  it('follows the name until then, once typing stops', () => {
    vi.useFakeTimers();
    const { container, rerender } = show();
    const other = 'Fire safety, part 3';
    expect(defaultPictureOf(other)).not.toBe(defaultPictureOf(TITLE));
    rerender(<CoverPicker {...PROPS} title={other} />);
    expect(big(container)).toBe(defaultPictureOf(TITLE));
    act(() => vi.runAllTimers());
    expect(big(container)).toBe(defaultPictureOf(other));
  });
});

describe('a picture of the person’s own', () => {
  it('is made small and handed on', async () => {
    vi.mocked(shrink).mockResolvedValue(PICTURE);
    const { container } = show();
    expect(screen.getByRole('button', { name: C.upload })).toBeTruthy();
    await chooseFile(container);
    expect(onUpload).toHaveBeenCalledExactlyOnceWith(PICTURE);
  });

  it('is the fifth choice, chosen and big, and can be changed', () => {
    const { container } = show({ own: OWN });
    expect(radios()).toHaveLength(5);
    expect(screen.getByRole<HTMLInputElement>('radio', { name: C.own }).checked).toBe(true);
    expect(big(container)).toBe(OWN);
    expect(screen.getByRole('button', { name: C.change })).toBeTruthy();
  });

  it('can be gone back to after a photo', async () => {
    const [first] = choicesOf(TITLE, '');
    show({ own: OWN, photo: first?.name });
    expect(radios()[0]?.checked).toBe(true);
    await userEvent.click(screen.getByRole('radio', { name: C.own }));
    expect(onPhoto).toHaveBeenCalledWith('');
  });

  it('is told apart from a file that is no picture', async () => {
    vi.mocked(shrink).mockResolvedValue(null);
    const { container } = show();
    await chooseFile(container);
    expect(screen.getByText(C.unreadable).closest('[aria-live]')).toBeTruthy();
    expect(onUpload).not.toHaveBeenCalled();
  });
});
