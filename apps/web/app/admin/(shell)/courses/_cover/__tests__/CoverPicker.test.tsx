import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { shrink } from '../../../brand/_screen/shrink';
import { whyNot } from '../../../brand/_screen/why-not';
import { COVER_COPY as C } from '../cover-copy';
import { CoverPicker, type CoverPickerProps } from '../CoverPicker';
import { choicesOf, defaultPictureOf } from '../picture';
import { useReading } from '../useReading';

vi.mock('../../../brand/_screen/shrink', () => ({ shrink: vi.fn() }));
vi.mock('../../../brand/_screen/why-not', () => ({ whyNot: vi.fn() }));

vi.mock('../defaults', () => ({
  DEFAULT_PICTURES: [
    { name: 'two-people-plans', src: '/one.webp', shows: 'Photo one' },
    { name: 'desk-forest', src: '/two.webp', shows: 'Photo two' },
    { name: 'notebook-window', src: '/three.webp', shows: 'Photo three' },
    { name: 'team-table', src: '/four.webp', shows: 'Photo four' },
    { name: 'two-people-notes', src: '/five.webp', shows: 'Photo five' },
    { name: 'desk-sunset', src: '/six.webp', shows: 'Photo six', at: '100% 40%' },
  ],
}));

const TITLE = 'Price talk';
const OWN = 'data:image/png;base64,AAAA';
const PICTURE = { contentType: 'image/png', data: 'AAAA' } as const;
const onPhoto = vi.fn();
const onUpload = vi.fn();
type PickerProps = Omit<CoverPickerProps, 'reading'>;
const PROPS: PickerProps = { title: TITLE, photo: '', own: null, onPhoto };

function Picker(props: PickerProps) {
  const reading = useReading(onUpload);
  return (
    <>
      <CoverPicker {...props} reading={reading} />
      <output>{reading.isReading ? 'reading' : 'idle'}</output>
    </>
  );
}

const show = (props: Partial<PickerProps> = {}) => renderInTheme(<Picker {...PROPS} {...props} />);
const change = () => screen.getByRole('button', { name: C.changeLabel });
const showOpen = (props?: Partial<PickerProps>) => {
  const shown = show(props);
  fireEvent.click(change());
  return shown;
};
const radios = () => screen.getAllByRole<HTMLInputElement>('radio');
const big = (container: HTMLElement) => container.querySelector('img')?.getAttribute('src');
const chooseFile = (container: HTMLElement) =>
  userEvent.upload(
    container.querySelector<HTMLInputElement>('input[type=file]') as HTMLInputElement,
    new File(['x'], 'me.png', { type: 'image/png' }),
  );

beforeEach(() => {
  vi.clearAllMocks();
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

describe('choosing the picture of a course', () => {
  it('starts as the picture alone, with one button on it', () => {
    show();
    const [first] = choicesOf(TITLE, '');
    expect(screen.getByRole('group', { name: C.title })).toBeTruthy();
    expect(screen.getByRole('img', { name: C.now(first?.shows ?? '') })).toBeTruthy();
    expect(screen.getAllByRole('button')).toEqual([change()]);
    expect(change().textContent).toBe(C.change);
    expect(change().getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('radio')).toBeNull();
  });

  it('keeps the person in the photo in view, in the large picture and in its choice', () => {
    const { container } = showOpen({ photo: 'desk-sunset' });
    const photos = [...container.querySelectorAll<HTMLImageElement>('img[src="/six.webp"]')];
    expect(photos.map((photo) => photo.style.objectPosition)).toEqual(['100% 40%', '100% 40%']);
  });

  it('opens at the chosen one of five named photos, with an upload beside them', () => {
    const { container } = showOpen();
    expect(change().getAttribute('aria-expanded')).toBe('true');
    expect(document.getElementById(change().getAttribute('aria-controls') ?? '')).toBeTruthy();
    expect(screen.getByRole('radiogroup', { name: C.pictures })).toBeTruthy();
    expect(screen.getByRole('button', { name: C.uploadLabel })).toBeTruthy();
    expect(document.activeElement).toBe(radios()[0]);
    expect(radios().map(({ checked }) => checked)).toEqual([true, false, false, false, false]);
    expect(radios().every((radio) => (radio.getAttribute('aria-label') ?? '').length > 5)).toBe(
      true,
    );
    expect(big(container)).toBe(defaultPictureOf(TITLE));
  });

  it('closes on Escape, with the focus back on the button', () => {
    showOpen();
    fireEvent.keyDown(document.activeElement as Element, { key: 'Escape' });
    expect(screen.queryByRole('radio')).toBeNull();
    expect(document.activeElement).toBe(change());
  });

  it('opens at the chosen one right after typing, and the focus stays on it', () => {
    vi.useFakeTimers();
    const other = 'Fire safety, part 3';
    const { container, rerender } = show();
    rerender(<Picker {...PROPS} title={other} />);
    fireEvent.click(change());
    act(() => vi.runAllTimers());
    expect(radios()[0]?.checked).toBe(true);
    expect(document.activeElement).toBe(radios()[0]);
    expect(big(container)).toBe(defaultPictureOf(other));
  });

  it('offers the photos of the name it has by then, also when one was chosen before', () => {
    const other = 'Fire safety, part 3';
    const { rerender } = show({ title: '' });
    // As after a reload, when what was typed and chosen comes back a moment later.
    const chosen = choicesOf(other, '')[1]?.name ?? '';
    rerender(<Picker {...PROPS} title={other} photo={chosen} />);
    fireEvent.click(change());
    const offered = choicesOf(other, chosen).map(({ shows }) => shows);
    expect(radios().map((radio) => radio.getAttribute('aria-label'))).toEqual([
      C.default(offered[0] ?? ''),
      ...offered.slice(1),
    ]);
    expect(document.activeElement).toBe(radios()[1]);
  });

  it('gives the focus back to the button after a choice and a press on nothing', async () => {
    renderInTheme(
      <main tabIndex={-1}>
        <Picker {...PROPS} />
      </main>,
    );
    fireEvent.click(change());
    await userEvent.click(radios()[2] as HTMLInputElement);
    await userEvent.click(screen.getByRole('main'));
    expect(screen.queryByRole('radio')).toBeNull();
    expect(document.activeElement).toBe(change());
  });

  it('gives it back on Escape too when a press inside had taken it away', async () => {
    showOpen();
    await userEvent.click(screen.getByRole('img', { name: /./ }));
    expect(document.activeElement).toBe(document.body);
    await userEvent.keyboard('{Escape}');
    expect(document.activeElement).toBe(change());
  });

  it.each([
    ['the field that was pressed', 'Other'],
    ['the heading a press led to', 'Next'],
  ])('leaves the focus on %s', async (_where, pressed) => {
    renderInTheme(
      <main tabIndex={-1}>
        <Picker {...PROPS} />
        <input aria-label="Other" />
        <h1 tabIndex={-1}>Step 2</h1>
        <button
          type="button"
          aria-label="Next"
          onClick={() => screen.getByText('Step 2').focus()}
        />
      </main>,
    );
    fireEvent.click(change());
    await userEvent.click(screen.getByLabelText(pressed));
    expect(screen.queryByRole('radio')).toBeNull();
    const now = pressed === 'Next' ? screen.getByText('Step 2') : screen.getByLabelText(pressed);
    expect(document.activeElement).toBe(now);
  });

  it('closes on the button and on a press elsewhere, but not on one inside', () => {
    showOpen();
    fireEvent.click(change());
    expect(screen.queryByRole('radio')).toBeNull();
    fireEvent.click(change());
    fireEvent.click(radios()[1] as HTMLInputElement);
    expect(radios()).toHaveLength(5);
    fireEvent.click(document.body);
    expect(screen.queryByRole('radio')).toBeNull();
  });

  it('takes one press, or an arrow key', async () => {
    showOpen();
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
    const { container, rerender } = showOpen({ photo: second?.name });
    const before = radios().map((radio) => radio.getAttribute('aria-label'));
    rerender(<Picker {...PROPS} photo={second?.name ?? ''} title="Something else" />);
    act(() => vi.runAllTimers());
    expect(big(container)).toBe(second?.src);
    expect(radios().map((radio) => radio.getAttribute('aria-label'))).toEqual(before);
  });

  it('follows the name until then, once typing stops', () => {
    vi.useFakeTimers();
    const { container, rerender } = show();
    const other = 'Fire safety, part 3';
    expect(defaultPictureOf(other)).not.toBe(defaultPictureOf(TITLE));
    rerender(<Picker {...PROPS} title={other} />);
    expect(big(container)).toBe(defaultPictureOf(TITLE));
    act(() => vi.runAllTimers());
    expect(big(container)).toBe(defaultPictureOf(other));
  });
});

describe('a picture of the person’s own', () => {
  it('is made small and handed on', async () => {
    vi.mocked(shrink).mockResolvedValue(PICTURE);
    const { container } = showOpen();
    await chooseFile(container);
    expect(onUpload).toHaveBeenCalledExactlyOnceWith(PICTURE);
    expect(screen.getByText(C.chosen).closest('[aria-live]')).toBeTruthy();
  });

  it('takes the place of the fifth photo, chosen and big, and can be changed again', () => {
    const { container } = showOpen({ own: OWN });
    expect(screen.getByRole('img', { name: C.now(C.own) })).toBeTruthy();
    expect(radios()).toHaveLength(5);
    expect(screen.getByRole<HTMLInputElement>('radio', { name: C.own }).checked).toBe(true);
    expect(big(container)).toBe(OWN);
    expect(screen.getByRole('button', { name: C.uploadLabel })).toBeTruthy();
  });

  it('can be gone back to after a photo', async () => {
    const [first] = choicesOf(TITLE, '');
    showOpen({ own: OWN, photo: first?.name });
    expect(radios()[0]?.checked).toBe(true);
    await userEvent.click(screen.getByRole('radio', { name: C.own }));
    expect(onPhoto).toHaveBeenCalledWith('');
  });

  it.each(['unreadable', 'tooLarge'] as const)('is told apart from one that is %s', async (why) => {
    vi.mocked(shrink).mockResolvedValue(null);
    vi.mocked(whyNot).mockResolvedValue(why);
    const { container } = showOpen();
    await chooseFile(container);
    const answer = (await screen.findByText(C[why])).closest('[aria-live]');
    expect(vi.mocked(Element.prototype.scrollIntoView).mock.contexts.at(-1)).toBe(answer);
    expect(onUpload).not.toHaveBeenCalled();
  });
});

describe('a file that is still being read', () => {
  it('turns on the tile, and is forgotten when a photo is chosen meanwhile', async () => {
    let answer: (picture: typeof PICTURE) => void = () => undefined;
    vi.mocked(shrink).mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const { container } = showOpen();
    const state = () => container.querySelector('output')?.textContent;
    const upload = screen.getByRole('button', { name: C.uploadLabel });
    const turns = () => upload.querySelector('[data-spinner-ring]') !== null;
    expect(turns()).toBe(false);
    fireEvent.change(container.querySelector('input[type=file]') as HTMLInputElement, {
      target: { files: [new File(['x'], 'large.png', { type: 'image/png' })] },
    });
    expect(state()).toBe('reading');
    expect(upload.getAttribute('aria-busy')).toBe('true');
    expect(turns()).toBe(true);
    fireEvent.click(radios()[1] as HTMLInputElement);
    expect(state()).toBe('idle');
    expect(turns()).toBe(false);
    await act(async () => answer(PICTURE));
    expect(onUpload).not.toHaveBeenCalled();
    expect(onPhoto).toHaveBeenCalledOnce();
  });
});
