import { describe, expect, it } from 'vitest';
import { MailSettings, MailSettingsBody, MailSettingsSeen, MailTestResult } from '../index.js';

const server = {
  host: 'smtp.example.test',
  port: 587,
  secure: false,
  username: 'sender',
  fromName: 'Courses',
  fromAddress: 'courses@example.test',
};

describe('the mail server to save or try', () => {
  it('takes an empty password to keep the saved one, and leaves spaces in a new one', () => {
    expect(MailSettingsBody.parse(server)).toEqual(server);
    expect(MailSettingsBody.parse({ ...server, password: '' }).password).toBe('');
    const input = { ...server, host: ' smtp.example.test ', password: ' test ' };
    expect(MailSettingsBody.parse(input)).toEqual({ ...server, password: ' test ' });
  });

  it.each([
    { host: ' ' },
    { port: 0 },
    { port: 65536 },
    { port: 1.5 },
    { fromName: 'A\r\nBcc: b@example.test' },
    { fromName: 'A <b@example.test>' },
    { fromAddress: 'A <b@example.test>' },
    { fromAddress: 'a@example.test,b@example.test' },
    { to: 'other@example.test' },
  ])('refuses %o', (change) => {
    expect(MailSettingsBody.safeParse({ ...server, ...change }).success).toBe(false);
  });
});

it('only says whether a password is saved', () => {
  const settings = { ...server, hasPassword: true };
  const saved = { source: 'saved', settings: { ...settings, password: 'test' } };
  expect(MailSettings.parse(saved)).toEqual({ source: 'saved', settings });
  const dated = { ...settings, savedAt: '2026-05-04T09:00:00.000Z' };
  expect(MailSettings.parse({ source: 'saved', settings: dated }).settings).toEqual(dated);
  expect(MailSettings.parse({ source: 'server' })).toEqual({ source: 'server' });
  expect(MailSettings.parse({ source: 'none' })).toEqual({ source: 'none' });
  const keyless = { source: 'none', needsKey: true };
  expect(MailSettings.parse(keyless)).toEqual(keyless);
});

it('takes when the settings on screen were saved, that there were none, or nothing', () => {
  const savedAt = '2026-05-04T09:00:00.000Z';
  expect(MailSettingsSeen.parse({ savedAt })).toEqual({ savedAt });
  expect(MailSettingsSeen.parse({ savedAt: 'none' })).toEqual({ savedAt: 'none' });
  expect(MailSettingsSeen.parse({})).toEqual({});
  expect(MailSettingsSeen.safeParse({ savedAt: 'yesterday' }).success).toBe(false);
});

it('only takes a known answer to the test email', () => {
  expect(MailTestResult.parse({ result: 'sign_in_refused' }).result).toBe('sign_in_refused');
  expect(MailTestResult.safeParse({ result: '535 Authentication failed' }).success).toBe(false);
});
