import { describe, expect, it } from 'vitest';
import {
  addedTo,
  addonAbout,
  addonAsks,
  AddonFile,
  addonTool,
  cutToAsks,
  isWithinAsks,
  type AddonAccess,
} from '../addons.js';

const HOST = 'https://quiz.example.test';
const PART = 'https://purl.imsglobal.org/spec/lti-tool-configuration';
const ROSTER = 'https://purl.imsglobal.org/spec/lti-nrps/scope/contextmembership.readonly';
const ROLES = 'https://purl.imsglobal.org/spec/lti/claim/roles';
const fileWith = (part: object = {}, rest: object = {}) =>
  AddonFile.parse({
    client_name: 'Quiz',
    initiate_login_uri: `${HOST}/login`,
    redirect_uris: [`${HOST}/launch`],
    jwks_uri: `${HOST}/keys`,
    [PART]: { domain: 'Quiz.Example.Test', target_link_uri: `${HOST}/launch`, ...part },
    open_lms_addon: { maker: 'Example Learning' },
    ...rest,
  });

describe('the file of an add-on', () => {
  it('asks for nothing it does not name', () => {
    expect(addonAsks(fileWith())).toEqual({ fields: [], roster: 'off', events: [] });
    expect(addonAsks(fileWith({ claims: ['sub', 'iss', 'locale'] })).fields).toEqual([]);
  });

  it('asks for what its claims, its services and its webhook name', () => {
    const webhook = {
      url: `${HOST}/hook`,
      events: ['certificate.given', 'person.enrolled'],
    };
    const more = { scope: `other ${ROSTER}`, open_lms_addon: { maker: 'Example', webhook } };
    expect(addonAsks(fileWith({ claims: [ROLES, 'email', 'given_name'] }, more))).toEqual({
      fields: ['name', 'email', 'roles'],
      roster: 'emails',
      events: ['person.enrolled', 'certificate.given'],
    });
    expect(addonAsks(fileWith({ claims: ['name'] }, more)).roster).toBe('names');
  });

  it('takes only a small PNG that is in the file itself as its icon', () => {
    const withIcon = (icon: string) => () =>
      fileWith({}, { open_lms_addon: { maker: 'Example', icon } });
    expect(withIcon('data:image/png;base64,AAAA')).not.toThrow();
    for (const icon of [
      'https://quiz.example.test/icon.png',
      'data:image/svg+xml;base64,AAAA',
      'data:image/png;base64,A"B',
      `data:image/png;base64,${'A'.repeat(40_000)}`,
    ]) {
      expect(withIcon(icon)).toThrow();
    }
  });

  it('keeps nothing we do not know of', () => {
    const file = fileWith({ secret_parameters: { a: 'b' } }, { client_secret: 'made-up' });
    expect(JSON.stringify(file)).not.toContain('secret');
    expect(addonAbout(file)).toEqual({ domain: 'quiz.example.test', maker: 'Example Learning' });
  });

  it('gives the tool its addresses, and a picker only when it has one', () => {
    expect(addonTool(fileWith()).deepLinkUrl).toBeUndefined();
    const messages = [{ type: 'LtiDeepLinkingRequest' }];
    expect(addonTool(fileWith({ messages }))).toMatchObject({
      name: 'Quiz',
      deepLinkUrl: `${HOST}/launch`,
      key: { kind: 'jwks_url', url: `${HOST}/keys` },
      custom: {},
    });
  });

  it.each([
    [{}, { client_name: '\u200b' }],
    [{}, { jwks_uri: undefined }],
    [{}, { initiate_login_uri: 'https://someone:word@quiz.example.test/login' }],
    [{ domain: 'a b.example.test' }, {}],
    [{ custom_parameters: { 'not a name': 'x' } }, {}],
    [{}, { open_lms_addon: undefined }],
    [{}, { open_lms_addon: { maker: 'E', webhook: { url: 'http://x.test', events: ['test'] } } }],
  ])('is refused when a part is missing or wrong: %j %j', (part, rest) => {
    expect(() => fileWith(part, rest)).toThrow();
  });
});

it('takes only what was asked for, and always less', () => {
  const asked = { fields: ['name' as const], roster: 'names' as const, events: [] };
  const none = { fields: [], roster: 'off' as const, events: [] };
  expect(isWithinAsks(asked, asked)).toBe(true);
  expect(isWithinAsks(none, asked)).toBe(true);
  expect(isWithinAsks({ ...none, fields: ['email'] }, asked)).toBe(false);
  expect(isWithinAsks({ ...none, roster: 'emails' }, asked)).toBe(false);
  expect(isWithinAsks({ ...none, events: ['course.completed'] }, asked)).toBe(false);
});

it('leaves of what is allowed only what is asked for, and names what is new', () => {
  const before: AddonAccess = {
    fields: ['name', 'email'],
    roster: 'emails',
    events: ['course.completed'],
  };
  const now: AddonAccess = {
    fields: ['name', 'roles'],
    roster: 'names',
    events: ['person.enrolled', 'course.completed'],
  };
  expect(cutToAsks(before, now)).toEqual({
    fields: ['name'],
    roster: 'names',
    events: ['course.completed'],
  });
  expect(addedTo(before, now)).toEqual({
    fields: ['roles'],
    roster: 'off',
    events: ['person.enrolled'],
  });
  expect(addedTo(now, before)).toEqual({ fields: ['email'], roster: 'emails', events: [] });
});
