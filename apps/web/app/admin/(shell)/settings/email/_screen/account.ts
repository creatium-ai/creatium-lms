import type { MailSettings, MailSettingsBody, MailSettingsSeen } from '@open-lms/contracts';
import type { MailField } from './change';

export const OTHER = { value: 'other', label: 'Another provider', host: '', port: 587, hint: '' };
export const PROVIDERS = [
  {
    value: 'google',
    label: 'Google Workspace or Gmail',
    host: 'smtp.gmail.com',
    port: 465,
    hint: 'In your Google Account, turn on 2-Step Verification and search for App passwords.',
  },
  {
    value: 'microsoft',
    label: 'Microsoft 365',
    host: 'smtp.office365.com',
    port: 587,
    hint: 'Microsoft blocks this by default. Ask your Microsoft 365 admin to allow Authenticated SMTP for this mailbox, or choose Another provider.',
  },
  OTHER,
] as const;

export type Values = Record<MailField, string>;
type Stored = MailSettings['settings'];

export function providerOf(saved: Stored) {
  if (!saved) {
    return PROVIDERS[0];
  }
  return (
    PROVIDERS.find(
      ({ host, port }) =>
        host === saved.host && port === saved.port && (port === 465) === saved.secure,
    ) ?? OTHER
  );
}

/** A new account sends as the company, unless someone types another name. */
export function valuesOf(saved: Stored, provider = providerOf(saved), company = ''): Values {
  const { host, port, username } =
    saved && provider === providerOf(saved) ? saved : { ...provider, username: '' };
  return {
    host,
    port: String(port),
    username,
    password: '',
    fromName: saved?.fromName ?? company,
    fromAddress: saved?.fromAddress ?? '',
  };
}

/** Only a server of one's own can go without a login. */
export const hasNoLogin = (provider: MailDraft['provider'], { username }: Values): boolean =>
  provider === OTHER && !username.trim();

/** What the form shows, and the settings it was made from. */
export interface MailDraft {
  settings: MailSettings;
  provider: (typeof PROVIDERS)[number];
  values: Values;
}

export const draftOf = (
  settings: MailSettings,
  company: string,
  provider: MailDraft['provider'] = providerOf(settings.settings),
): MailDraft => ({ settings, provider, values: valuesOf(settings.settings, provider, company) });

/** Which settings the form was made from. The API takes no change made from older ones. */
export const seenOf = ({ source, settings }: MailSettings): MailSettingsSeen => ({
  savedAt: source === 'saved' ? settings?.savedAt : 'none',
});

export function canReuse(saved: Stored, values: Values): boolean {
  return Boolean(
    saved?.hasPassword &&
    saved.host === values.host.trim() &&
    saved.username === values.username.trim(),
  );
}

export function bodyOf(saved: Stored, values: Values): MailSettingsBody {
  const { password, host, username, fromName, fromAddress } = values;
  const port = Number(values.port);
  const sameServer = saved?.host === host.trim() && saved.port === port;
  const secure = sameServer ? saved.secure : port === 465;
  return { host, port, secure, username, ...(password && { password }), fromName, fromAddress };
}
