import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { FontPreview } from '../FontPreview';

const loaded = new Set<FontFace>();
const original = Object.getOwnPropertyDescriptor(document, 'fonts');
const decode = vi.fn().mockResolvedValue(undefined);

beforeEach(() => {
  Object.defineProperty(document, 'fonts', { value: loaded, configurable: true });
  vi.stubGlobal(
    'FontFace',
    class {
      constructor(
        readonly family: string,
        readonly bytes: ArrayBuffer,
        readonly options: FontFaceDescriptors,
      ) {}
      load = decode;
    },
  );
});

afterEach(() => {
  cleanup();
  loaded.clear();
  vi.unstubAllGlobals();
  if (original) {
    Object.defineProperty(document, 'fonts', original);
  } else {
    Reflect.deleteProperty(document, 'fonts');
  }
});

function font(name: string): File {
  const header = new DataView(new ArrayBuffer(32));
  header.setUint32(0, 0x00010000);
  header.setUint16(4, 1);
  header.setUint32(20, 28);
  header.setUint32(24, 4);
  return Object.assign(new File([header.buffer], name), { arrayBuffer: async () => header.buffer });
}

const click = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const agree = () => userEvent.click(screen.getByRole('checkbox'));
const file = (style = 'Regular') => screen.getByLabelText(`${style} font`, { selector: 'input' });
const pick = (name: string, style?: string) =>
  fireEvent.change(file(style), { target: { files: [font(name)] } });

async function open() {
  renderInTheme(<FontPreview />);
  await click('Try your own font');
  expect(screen.queryByText('Choose file')).toBeNull();
  await agree();
}

describe('company font specimen', () => {
  it('uses only licensed selections and restores Inter on removal or reset', async () => {
    await open();
    pick('Sample.TTF');
    await screen.findByText('Sample.TTF');
    await waitFor(() => expect(loaded.size).toBe(1));
    pick('Strong.ttf', 'Bold');
    await screen.findByText('Strong.ttf');
    pick('Emphasis.ttf', 'Italic');
    await screen.findByText('Emphasis.ttf');
    await waitFor(() => expect(loaded.size).toBe(3));
    expect(screen.getByText('Welcome back, Asha').style.fontFamily).toContain('Preview-');
    await click('Remove Bold font');
    expect(loaded.size).toBe(2);
    await click('Use Inter');
    expect(loaded.size).toBe(0);
    expect(screen.getByText('Inter')).toBeTruthy();
    expect(screen.getByText('Listening well').style.fontFamily).toBe('');
  });

  it('keeps an existing font on bad replacements, then clears it when consent is withdrawn', async () => {
    await open();
    pick('Good.ttf');
    await screen.findByText('Good.ttf');
    pick('Wrong.woff');
    expect((await screen.findByRole('alert')).textContent).toContain('valid');
    decode.mockRejectedValueOnce(new Error('internal error'));
    pick('Broken.ttf');
    await screen.findByText(/could not be read/);
    expect(screen.getByText('Good.ttf')).toBeTruthy();
    expect(loaded.size).toBe(1);
    await agree();
    expect(loaded.size).toBe(0);
    await agree();
    expect(screen.queryByText('Good.ttf')).toBeNull();
  });

  it('releases the old face on replacement and the last face on leaving Brand', async () => {
    await open();
    pick('A.ttf');
    await screen.findByText('A.ttf');
    await waitFor(() => expect(loaded.size).toBe(1));
    const [first] = loaded;
    pick('B.ttf');
    await screen.findByText('B.ttf');
    // The name is on the page a moment before the browser has the new face.
    await waitFor(() => expect(Array.from(loaded)).not.toContain(first));
    expect(loaded.size).toBe(1);
    cleanup();
    expect(loaded.size).toBe(0);
  });
});
