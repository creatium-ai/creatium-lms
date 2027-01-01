import { describe, expect, it } from 'vitest';
import { ADDON, anAddonFile } from '../../__tests__/addon-file.js';
import { readAddonFile } from '../file.js';

const LISTED = ['addon.example.test'];
const PART = 'https://purl.imsglobal.org/spec/lti-tool-configuration';
const ELSEWHERE = 'https://elsewhere.example.test/a';
const read = (text: string) => readAddonFile(text, LISTED);

describe('reading the file of an add-on', () => {
  it('takes one whose every address is listed, also with a mark at its start', () => {
    expect(read(anAddonFile()).kind).toBe('file');
    expect(read(`\uFEFF${anAddonFile()}`).kind).toBe('file');
  });

  it.each(['', 'null', '[]', '{"client_name":', '<html></html>'])('refuses %j', (text) => {
    expect(read(text).kind).toBe('wrong');
  });

  it('names what is missing, for its maker', () => {
    expect(read(anAddonFile({ jwks_uri: undefined }))).toEqual({
      kind: 'wrong',
      parts: ['jwks_uri'],
    });
  });

  it('refuses half a character, which the database does not take', () => {
    expect(read(anAddonFile({ client_name: 'Quiz \ud83d' })).kind).toBe('wrong');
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
  ])('refuses one with %s on a host that is not listed', (_, changes) => {
    expect(read(anAddonFile(changes))).toEqual({
      kind: 'not_listed',
      hosts: ['elsewhere.example.test'],
    });
  });
});
