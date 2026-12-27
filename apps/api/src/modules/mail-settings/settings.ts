import { isDeepStrictEqual } from 'node:util';
import { type MailSettings, type MailSettingsBody } from '@open-lms/contracts';
import {
  findMailSettings,
  resealMailPassword,
  type Database,
  type MailSettingsInput,
  type MailSettingsRow,
} from '@open-lms/db';
import { type Log } from '../../http/request-context.js';
import { type SmtpSettings } from '../../mail/settings.js';
import { type LiveMailer } from '../../mail/start.js';
import { type SecretBox, type SecretOwner } from '../secrets/secret-box.js';
import { mayUseOwnMail } from './install.js';

export interface MailAdmin {
  mailer: LiveMailer;
  box?: SecretBox;
}

type Fields = Omit<MailSettingsBody, 'password'>;

// A password belongs to the install, and opens only for this user at this server.
const ownerOf = ({ host, username }: Fields): SecretOwner => ({
  secretFor: 'mail',
  organisationId: 'install',
  provider: username,
  sentTo: host,
});

export function openedPassword(row: MailSettingsRow, box?: SecretBox): string | undefined {
  const { sealedPassword, sealedWith } = row;
  if (sealedPassword && sealedWith) {
    return box?.open({ sealedKey: sealedPassword, sealedWith }, ownerOf(row));
  }
  return undefined;
}

// Pick the fields explicitly. A form can also hold a password, and a row its sealed copy.
function fieldsOf({ host, port, secure, username, fromName, fromAddress }: Fields): Fields {
  return { host, port, secure, username, fromName, fromAddress };
}

export function toStore(
  fields: Fields,
  password: string | undefined,
  box: SecretBox,
): MailSettingsInput {
  const sealed = password ? box.seal(password, ownerOf(fields)) : undefined;
  return {
    ...fieldsOf(fields),
    sealedPassword: sealed?.sealedKey ?? null,
    sealedWith: sealed?.sealedWith ?? null,
  };
}

/**
 * Whether `row` is what saving `body` made. Only the person who saved it is told whether a password
 * is the saved one: anyone else could try passwords against a colleague's.
 */
export function isSavedBy(
  actorId: string,
  body: MailSettingsBody,
  box?: SecretBox,
): (row: MailSettingsRow) => boolean {
  const hasPassword = (row: MailSettingsRow): boolean =>
    row.updatedBy === actorId && openedPassword(row, box) === body.password;
  return (row) =>
    isDeepStrictEqual(fieldsOf(row), fieldsOf(body)) && (!body.password || hasPassword(row));
}

/** What an admin may see. A password that no longer opens has to be typed in again. */
export function describeMail(row?: MailSettingsRow, box?: SecretBox): MailSettings {
  const needsKey = box ? {} : { needsKey: true as const };
  if (!row) {
    return { source: 'none', ...needsKey };
  }
  const hasPassword = openedPassword(row, box) !== undefined;
  const passwordLost = row.sealedPassword !== null && !hasPassword;
  return {
    source: 'saved',
    settings: {
      ...fieldsOf(row),
      hasPassword,
      ...(passwordLost && { passwordLost }),
      savedAt: row.updatedAt.toISOString(),
    },
    ...needsKey,
  };
}

export function smtpOf(fields: Fields, password?: string): SmtpSettings {
  const { host, port, secure, username, fromName, fromAddress } = fields;
  // Quote the name so even a comma in it cannot start another address.
  const from = fromName ? `${JSON.stringify(fromName)} <${fromAddress}>` : fromAddress;
  return { host, port, secure, user: username || undefined, password, from, typedIn: true };
}

/** An unreadable password is a failed read. Keep using the last working settings. */
async function readSaved(db: Database, row: MailSettingsRow, box?: SecretBox) {
  const password = openedPassword(row, box);
  if (row.sealedPassword !== null && !password) {
    throw new Error('Enter the mail password again in Settings > Email.');
  }
  if (box && password && row.sealedWith && box.isOld({ sealedWith: row.sealedWith })) {
    await resealMailPassword(db, row, box.seal(password, ownerOf(row)));
  }
  return smtpOf(row, password);
}

/**
 * Reads the saved account again and again. On an install that several companies share it reads as
 * no account: their mail must not go through the server of one of them.
 */
export function savedMail(
  db: Database,
  box: SecretBox | undefined,
  log: Log,
): () => Promise<SmtpSettings | undefined> {
  let said = false;
  return async () => {
    const row = await findMailSettings(db);
    const unused = row !== undefined && !(await mayUseOwnMail(db));
    if (unused && !said) {
      log({
        level: 'warn',
        msg: 'The email settings saved in the LMS are not used: more than one company can use this install. Set SMTP_HOST, SMTP_PORT and MAIL_FROM on the server.',
      });
    }
    said = unused;
    return row && !unused ? readSaved(db, row, box) : undefined;
  };
}
