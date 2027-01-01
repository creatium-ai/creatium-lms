import { BADGE_PICTURE_MAX_BYTES, PICTURE_MAX_BYTES } from '@open-lms/contracts';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { shrink, type ShrinkKind } from '../shrink';

/** What a browser makes of a picture of pure noise, the hardest one to make small, per pixel. */
const BYTES: Readonly<Record<string, number>> = { 'image/png': 2.8, 'image/jpeg': 0.45 };
let edges: number[];

// As Safari does it: asked for a WebP, it writes a PNG.
function toBlob(this: HTMLCanvasElement, done: BlobCallback, asked = 'image/png') {
  const type = asked === 'image/webp' ? 'image/png' : asked;
  edges.push(this.width);
  done(new Blob([new Uint8Array(this.width * this.height * (BYTES[type] ?? 0))], { type }));
}

beforeEach(() => {
  edges = [];
  vi.stubGlobal('createImageBitmap', async () => ({ width: 4000, height: 4000 }));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(toBlob);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it.each<ShrinkKind>(['background', 'cover', 'logo', 'coach'])(
  'makes even the hardest %s small enough to send',
  async (kind) => {
    const body = await shrink(new File(['x'], 'noise.png', { type: 'image/png' }), kind);
    expect(body).not.toBeNull();
    expect(atob(body?.data ?? '').length).toBeLessThanOrEqual(PICTURE_MAX_BYTES);
    expect(edges).toEqual([...edges].sort((a, z) => z - a));
  },
);

it('makes even the hardest picture of a badge a small PNG, which keeps a clear background', async () => {
  const body = await shrink(new File(['x'], 'noise.jpg', { type: 'image/jpeg' }), 'badge');
  expect(body?.contentType).toBe('image/png');
  expect(atob(body?.data ?? '').length).toBeLessThanOrEqual(BADGE_PICTURE_MAX_BYTES);
  expect(Math.max(...edges)).toBe(256);
});

it.each([
  { width: 1024, height: 512, edge: 256, draw: [0, 64, 256, 128] },
  { width: 32, height: 64, edge: 64, draw: [16, 0, 32, 64] },
])(
  'fits a $width by $height icon on a transparent square',
  async ({ width, height, edge, draw }) => {
    const picture = { width, height };
    vi.stubGlobal('createImageBitmap', async () => picture);
    const drawImage = vi.fn();
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue({
      drawImage,
    } as unknown as CanvasRenderingContext2D);
    const body = await shrink(new File(['x'], 'wide.jpg', { type: 'image/jpeg' }), 'icon');
    expect(body?.contentType).toBe('image/png');
    expect(edges).toEqual([edge]);
    expect(drawImage).toHaveBeenCalledWith(picture, ...draw);
    expect(vi.mocked(HTMLCanvasElement.prototype.toBlob).mock.instances[0]).toMatchObject({
      height: edge,
    });
  },
);
