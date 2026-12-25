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

  it('can come with paid support', () => {
    const env = { SUPPORT_EMAIL: 'help@example.com', SUPPORT_PRICE: ' $10 a month ' };
    expect(supportSettings({ ...env, SUPPORT_INCLUDES: 'Help setting up | Calls|' })?.paid).toEqual(
      {
        price: '$10 a month',
        includes: ['Help setting up', 'Calls'],
      },
    );
    expect(supportSettings({ ...env, SUPPORT_PRICE: '' })).not.toHaveProperty('paid');
  });

  it.each([
    [{ SUPPORT_PRICE: '$10' }, 'go together'],
    [{ SUPPORT_INCLUDES: 'Calls' }, 'go together'],
    [{ SUPPORT_PRICE: '$10', SUPPORT_INCLUDES: ' | ' }, 'go together'],
    [{ SUPPORT_PRICE: 'x'.repeat(41), SUPPORT_INCLUDES: 'Calls' }, 'up to 40'],
    [{ SUPPORT_PRICE: '$10', SUPPORT_INCLUDES: 'a|b|c|d|e|f|g' }, 'up to 6 lines'],
    [{ SUPPORT_PRICE: '$10', SUPPORT_INCLUDES: 'x'.repeat(81) }, 'up to 6 lines'],
    [{ SUPPORT_EMAIL: '', SUPPORT_PRICE: '$10', SUPPORT_INCLUDES: 'Calls' }, 'needs SUPPORT_EMAIL'],
  ])('stops the start with %o', (env, why) => {
    expect(() => supportSettings({ SUPPORT_EMAIL: 'help@example.com', ...env })).toThrow(why);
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
