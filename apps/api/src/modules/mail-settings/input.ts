import { type MailSettingsBody } from '@open-lms/contracts';
import { findMailSettings, type Database } from '@open-lms/db';
import { ApiError } from '../../errors.js';
import { checkedSmtpSettings, MailSettingsError, type SmtpSettings } from '../../mail/settings.js';
import { INSTALL_KEY_VAR } from '../secrets/install-key.js';
import { type SecretBox } from '../secrets/secret-box.js';
import { openedPassword, smtpOf, type MailAdmin } from './settings.js';

const invalid = (field: string, message: string) =>
  new ApiError('validation_failed', message, [{ path: `body.${field}`, message }]);

export function boxOf({ box }: MailAdmin): SecretBox {
  if (!box) {
    const message = `Ask whoever runs this install to set ${INSTALL_KEY_VAR} before you save email settings.`;
    throw new ApiError('conflict', message, [{ path: INSTALL_KEY_VAR, message }]);
  }
  return box;
}

async function passwordFor(db: Database, mail: MailAdmin, body: MailSettingsBody) {
  if (body.password || mail.mailer.server) {
    return { password: body.password || undefined };
  }
  const row = await findMailSettings(db);
  if (!row?.sealedPassword) {
    return {};
  }
  const same = row.host === body.host && row.username === body.username;
  const saved = same && openedPassword(row, boxOf(mail));
  if (!saved) {
    throw invalid('password', 'Enter the password again for this server and user name.');
  }
  return { password: saved, previous: row.sealedPassword };
}

/** Saving and testing check the same fields and reuse a password under the same conditions. */
export async function settingsFor(
  db: Database,
  mail: MailAdmin,
  body: MailSettingsBody,
): Promise<{ settings: SmtpSettings; previous?: string }> {
  const { password, previous } = await passwordFor(db, mail, body);
  try {
    return { settings: checkedSmtpSettings(smtpOf(body, password)), previous };
  } catch (err) {
    if (err instanceof MailSettingsError && err.field) {
      throw invalid(err.field, err.message);
    }
    throw err;
  }
}
