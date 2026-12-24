import { mayBeMailServer } from './guarded-socket.js';
import { webOrigin } from './web-origin.js';

type Env = Readonly<Record<string, string | undefined>>;

export interface SmtpSettings {
  host: string;
  port: number;
  /** TLS from the first byte. Without it the connection is upgraded before any login. */
  secure: boolean;
  user?: string;
  password?: string;
  from: string;
  /** Typed in by an admin, who may not run the server: some addresses are refused. */
  typedIn?: true;
}

const NEEDED = ['SMTP_HOST', 'SMTP_PORT', 'MAIL_FROM'] as const;
const OPTIONAL = ['SMTP_USER', 'SMTP_PASSWORD', 'SMTP_SECURE'] as const;
const TLS_PORT = 465;
const HOST = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$|^\[[0-9a-f:.]+\]$/i;
// One address, alone or after a name. No line break: this goes into a header as it is.
const SENDER = /^(?:[^<>\r\n]*<[^\s<>@]+@[^\s<>@]+>|[^\s<>@]+@[^\s<>@]+)$/;

const SERVER_ERRORS = {
  host: 'SMTP_HOST must be a host name or an IP address, without a scheme, port or path',
  port: 'SMTP_PORT must be a whole number from 1 to 65535',
  fromAddress:
    'MAIL_FROM must be an address such as no-reply@example.com, or a name with one: Name <no-reply@example.com>',
  password:
    'SMTP_USER and SMTP_PASSWORD go together: set both, or neither for a server with no login',
};

const FORM_ERRORS = {
  host: 'Enter the mail server name or IP address without a scheme, port or path.',
  port: 'Enter a whole number from 1 to 65535 for the port.',
  fromAddress: 'Enter one sender address such as no-reply@example.com.',
  password:
    'Enter both the user name and password, or leave both blank for a server without a login.',
};

// Errors name the setting that is wrong and never hold its value: they are logged.
export class MailSettingsError extends Error {
  constructor(
    message: string,
    readonly field?: keyof typeof FORM_ERRORS,
  ) {
    super(message);
  }
}

const given = (env: Env, name: string): string | undefined => env[name]?.trim() || undefined;

function secureOf(value: string | undefined, port: number): boolean {
  if (value === undefined) {
    return port === TLS_PORT;
  }
  if (value !== 'true' && value !== 'false') {
    throw new MailSettingsError('SMTP_SECURE must be true or false');
  }
  return value === 'true';
}

function loginOf(settings: SmtpSettings, error: string): { user?: string; password?: string } {
  const user = settings.user?.trim() || undefined;
  // Not trimmed: a space may be part of it.
  const password = settings.password || undefined;
  if ((user === undefined) !== (password === undefined)) {
    throw new MailSettingsError(error, 'password');
  }
  return user === undefined ? {} : { user, password };
}

function checked(settings: SmtpSettings, errors: typeof FORM_ERRORS): SmtpSettings {
  const { host, port, secure, from, typedIn } = settings;
  if (!HOST.test(host) || (typedIn && !mayBeMailServer(host))) {
    throw new MailSettingsError(errors.host, 'host');
  }
  if (!SENDER.test(from)) {
    throw new MailSettingsError(errors.fromAddress, 'fromAddress');
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new MailSettingsError(errors.port, 'port');
  }
  const login = loginOf(settings, errors.password);
  return { host, port, secure, ...login, from, ...(typedIn && { typedIn }) };
}

/** The same SMTP checks for settings saved by an administrator, with errors for the form. */
export function checkedSmtpSettings(settings: SmtpSettings): SmtpSettings {
  return checked(settings, FORM_ERRORS);
}

/**
 * The mail server to send through, or undefined when no mail setting is given, which is a
 * supported way to run. Half a set is refused, so a typo does not silently turn mail off.
 */
export function mailSettings(env: Env): SmtpSettings | undefined {
  if (![...NEEDED, ...OPTIONAL].some((name) => given(env, name))) {
    return undefined;
  }
  const missing = NEEDED.filter((name) => !given(env, name));
  if (missing.length > 0) {
    throw new MailSettingsError(
      `Mail is half set up: ${missing.join(', ')} missing. Set all of SMTP_HOST, SMTP_PORT and MAIL_FROM, or none of the mail settings.`,
    );
  }
  const [host, rawPort, from] = NEEDED.map((name) => given(env, name) ?? '');
  const port = /^\d+$/.test(rawPort) ? Number(rawPort) : NaN;
  const secure = secureOf(given(env, 'SMTP_SECURE'), port);
  const settings = checked(
    { host, port, from, secure, user: env.SMTP_USER, password: env.SMTP_PASSWORD },
    SERVER_ERRORS,
  );
  if (webOrigin(env) === undefined) {
    throw new MailSettingsError(
      'LMS_WEB_URL is needed to send mail: set it to the public address of the web app',
    );
  }
  return settings;
}
