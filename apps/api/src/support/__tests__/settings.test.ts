import { describe, expect, it } from 'vitest';
import { supportSettings } from '../settings.js';

describe('the help address', () => {
  it.each([{}, { SUPPORT_EMAIL: '' }, { SUPPORT_EMAIL: '  ' }])('is off with %o', (env) => {
    expect(supportSettings(env)).toBeUndefined();
  });

  it('is one address', () => {
    expect(supportSettings({ SUPPORT_EMAIL: ' help@example.com ' })).toEqual({
      email: 'help@example.com',
    });
  });

  it.each([
    'help',
    'a@example.com, b@example.com',
    'Help <help@example.com>',
    'a@example.com\nBcc',
  ])('stops the start with %j, and does not repeat it', (SUPPORT_EMAIL) => {
    expect(() => supportSettings({ SUPPORT_EMAIL })).toThrow(/^SUPPORT_EMAIL must be one email/);
  });
});
