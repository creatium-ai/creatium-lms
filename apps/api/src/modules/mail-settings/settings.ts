import { type MailSettings, type MailSettingsBody } from '@open-lms/contracts';
import {
  findMailSettings,
  resealMailPassword,
  type Database,
  type MailSettingsInput,
  type MailSettingsRow,
} from '@open-lms/db';
import { type SmtpSettings } from '../../mail/settings.js';
import { type LiveMailer } from '../../mail/start.js';
import { type SecretBox, type SecretOwner } from '../secrets/secret-box.js';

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

export function describeMail(row?: MailSettingsRow): MailSettings {
  if (!row) {
    return { source: 'none' };
  }
  return {
    source: 'saved',
    settings: { ...fieldsOf(row), hasPassword: row.sealedPassword !== null },
  };
}

export function smtpOf(fields: Fields, password?: string): SmtpSettings {
  const { host, port, secure, username, fromName, fromAddress } = fields;
  // Quote the name so even a comma in it cannot start another address.
  const from = fromName ? `${JSON.stringify(fromName)} <${fromAddress}>` : fromAddress;
  return { host, port, secure, user: username || undefined, password, from };
}

/** An unreadable password is a failed read. Keep using the last working settings. */
export async function readSavedMail(
  db: Database,
  box?: SecretBox,
): Promise<SmtpSettings | undefined> {
  const row = await findMailSettings(db);
  if (!row) {
    return undefined;
  }
  const password = openedPassword(row, box);
  if (row.sealedPassword !== null && !password) {
    throw new Error('Enter the mail password again in Settings > Email.');
  }
  if (box && password && row.sealedWith && box.isOld({ sealedWith: row.sealedWith })) {
    await resealMailPassword(db, row, box.seal(password, ownerOf(row)));
  }
  return smtpOf(row, password);
}
