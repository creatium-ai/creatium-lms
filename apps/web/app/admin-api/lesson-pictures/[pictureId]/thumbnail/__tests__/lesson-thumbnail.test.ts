// @vitest-environment node
import sharp from 'sharp';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readLessonPicture } from '../../../../../_api/lesson-pages';
import { GET } from '../route';

vi.mock('../../../../../_api/lesson-pages', () => ({ readLessonPicture: vi.fn() }));

const pictureId = '33333333-3333-4333-8333-333333333320';
const load = vi.mocked(readLessonPicture);
const get = (site = 'same-origin') =>
  GET(
    new Request('https://lms.example.org/admin-api/lesson-pictures/' + pictureId + '/thumbnail', {
      headers: { 'sec-fetch-site': site },
    }),
    { params: Promise.resolve({ pictureId }) },
  );

function offer(bytes: Buffer) {
  load.mockResolvedValue({
    ok: true,
    data: { version: pictureId, contentType: 'image/png', data: bytes.toString('base64') },
  });
}

beforeEach(() => {
  load.mockReset();
});

describe('a page picture in the course picker', () => {
  it('answers a small private WebP without the original metadata', async () => {
    offer(
      await sharp({ create: { width: 960, height: 720, channels: 3, background: 'white' } })
        .withMetadata()
        .png()
        .toBuffer(),
    );
    const answer = await get();
    expect(load).toHaveBeenCalledExactlyOnceWith(pictureId);
    expect(answer.status).toBe(200);
    expect(answer.headers.get('content-type')).toBe('image/webp');
    expect(answer.headers.get('cache-control')).toBe('private, no-store');
    const info = await sharp(Buffer.from(await answer.arrayBuffer())).metadata();
    expect(info).toMatchObject({ format: 'webp', width: 320, height: 180 });
    expect(info.exif).toBeUndefined();
  });

  it('will not enlarge a small original', async () => {
    offer(
      await sharp({ create: { width: 64, height: 36, channels: 3, background: 'white' } })
        .png()
        .toBuffer(),
    );
    const info = await sharp(Buffer.from(await (await get()).arrayBuffer())).metadata();
    expect(info).toMatchObject({ width: 64, height: 36 });
  });

  it('refuses other sites before looking up any picture', async () => {
    expect((await get('cross-site')).status).toBe(403);
    expect(load).not.toHaveBeenCalled();
  });

  it('keeps the permission check of the original picture', async () => {
    load.mockResolvedValue({
      ok: false,
      failure: { status: 403, code: 'forbidden', requestId: null },
    });
    expect((await get()).status).toBe(403);
  });

  it('does not deliver corrupt bytes as a picture', async () => {
    offer(Buffer.from('not an image'));
    expect((await get()).status).toBe(404);
  });
});
