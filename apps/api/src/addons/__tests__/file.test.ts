import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { ADDON, anAddonFile } from '../../__tests__/addon-file.js';
import { readAddonFile } from '../file.js';

const LISTED = ['addon.example.test'];
const PART = 'https://purl.imsglobal.org/spec/lti-tool-configuration';
const ELSEWHERE = 'https://elsewhere.example.test/a';
const read = (text: string) => readAddonFile(text, LISTED);

describe('reading the file of an add-on', () => {
  it('takes one whose every address is listed, also with a mark at its start', async () => {
    expect((await read(anAddonFile())).kind).toBe('file');
    expect((await read(`\uFEFF${anAddonFile()}`)).kind).toBe('file');
  });

  it.each(['', 'null', '[]', '{"client_name":', '<html></html>'])('refuses %j', async (text) => {
    expect((await read(text)).kind).toBe('wrong');
  });

  it('names what is missing, for its maker', async () => {
    expect(await read(anAddonFile({ jwks_uri: undefined }))).toEqual({
      kind: 'wrong',
      parts: ['jwks_uri'],
    });
  });

  it('refuses half a character, which the database does not take', async () => {
    expect((await read(anAddonFile({ client_name: 'Quiz \ud83d' }))).kind).toBe('wrong');
  });

  it.each([
    ['the login', { initiate_login_uri: ELSEWHERE }],
    ['a redirect', { redirect_uris: [...ADDON.redirect_uris, ELSEWHERE] }],
    ['the key', { jwks_uri: ELSEWHERE }],
    ['the launch', { [PART]: { ...ADDON[PART], target_link_uri: ELSEWHERE } }],
    [
      'the picker',
      {
        [PART]: {
          ...ADDON[PART],
          messages: [{ type: 'LtiDeepLinkingRequest', target_link_uri: ELSEWHERE }],
        },
      },
    ],
    ['its own domain', { [PART]: { ...ADDON[PART], domain: 'elsewhere.example.test' } }],
    [
      'the webhook',
      { open_lms_addon: { maker: 'E', webhook: { url: ELSEWHERE, events: ['course.completed'] } } },
    ],
  ])('refuses one with %s on a host that is not listed', async (_, changes) => {
    expect(await read(anAddonFile(changes))).toEqual({
      kind: 'not_listed',
      hosts: ['elsewhere.example.test'],
    });
  });
});

describe('the icon in the file', () => {
  const START = 'data:image/png;base64,';
  const drawn = (width: number, height = width) =>
    sharp({ create: { width, height, channels: 4, background: '#0f5c5c' } });
  const withIcon = (bytes: Buffer) => {
    const icon = `${START}${bytes.toString('base64')}`;
    return read(anAddonFile({ open_lms_addon: { maker: 'E', icon } }));
  };

  it('is drawn anew and small, with nothing else that was in it', async () => {
    const given = drawn(200).withExif({ IFD0: { Copyright: 'made-up words' } });
    const { icon = '' } = (await withIcon(await given.png().toBuffer())) as { icon?: string };
    expect(icon.startsWith(START)).toBe(true);
    const kept = await sharp(Buffer.from(icon.slice(START.length), 'base64')).metadata();
    expect(kept).toMatchObject({ format: 'png', width: 64, height: 64 });
    expect(kept.exif).toBeUndefined();
  });

  it.each([
    ['is not square', () => drawn(40, 20).png().toBuffer()],
    ['has too many pixels', () => drawn(300).png().toBuffer()],
    ['is of another type', () => drawn(40).jpeg().toBuffer()],
    ['only starts like one', () => Promise.resolve(Buffer.from('89504e470d0a1a0a00', 'hex'))],
  ])('is refused when it %s', async (_, make) => {
    expect(await withIcon(await make())).toEqual({
      kind: 'wrong',
      parts: ['open_lms_addon.icon'],
    });
  });

  it('is not read for an add-on that is not allowed', async () => {
    const open_lms_addon = { maker: 'E', icon: `${START}AAAA` };
    const file = anAddonFile({ jwks_uri: ELSEWHERE, open_lms_addon });
    expect((await read(file)).kind).toBe('not_listed');
  });
});
