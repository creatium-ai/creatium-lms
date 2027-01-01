import { addonRunsAt } from '@open-lms/contracts';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { ADDON, anAddonFile } from '../../__tests__/addon-file.js';
import { readAddonFile } from '../file.js';

const LISTED = ['addon.example.test'];
const PART = 'https://purl.imsglobal.org/spec/lti-tool-configuration';
const ELSEWHERE = 'https://elsewhere.example.test/a';
const read = (text: string, allowHttp = false) =>
  readAddonFile(text, { listed: LISTED, allowHttp });
const PLAIN = 'http://addon.example.test/a';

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
    ['initiate_login_uri', { initiate_login_uri: PLAIN }],
    ['redirect_uris', { redirect_uris: [...ADDON.redirect_uris, PLAIN] }],
    ['jwks_uri', { jwks_uri: PLAIN }],
    [`${PART}.target_link_uri`, { [PART]: { ...ADDON[PART], target_link_uri: PLAIN } }],
    [
      `${PART}.messages`,
      {
        [PART]: {
          ...ADDON[PART],
          messages: [{ type: 'LtiDeepLinkingRequest', target_link_uri: PLAIN }],
        },
      },
    ],
  ])('names an http address for its maker: %s', async (part, changes) => {
    const text = anAddonFile(changes);
    expect(await read(text)).toEqual({ kind: 'not_https', parts: [part] });
    expect((await read(text, true)).kind).toBe('file');
  });

  it('looks for a host on the list without its port, and says it with its port', async () => {
    const given = await read(anAddonFile({ jwks_uri: 'https://addon.example.test:8443/keys' }));
    expect(given).toMatchObject({ kind: 'file', hosts: ['addon.example.test'] });
    const { file } = given as Extract<typeof given, { kind: 'file' }>;
    expect(addonRunsAt(file)).toEqual(['addon.example.test', 'addon.example.test:8443']);
  });

  it('takes no webhook over http, also where tools may have it', async () => {
    const webhook = { url: PLAIN, events: ['course.completed'] };
    const text = anAddonFile({ open_lms_addon: { maker: 'E', webhook } });
    const refused = { kind: 'not_https', parts: ['open_lms_addon.webhook.url'] };
    expect(await read(text)).toEqual(refused);
    expect(await read(text, true)).toEqual(refused);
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
