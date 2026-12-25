import 'server-only';
import type { Permission } from '@open-lms/contracts';
import { loadMailSettings } from '../../_api/mail';

interface Viewer {
  permissions: readonly Permission[];
  manyLms?: true;
}

/** Only installs open to company sign-up set manyLms. Its absence leaves the API to decide. */
export async function mailSettingsFor(me: Viewer) {
  if (!me.permissions.includes('platform.manage') || me.manyLms) {
    return { ok: false, kind: 'forbidden' } as const;
  }
  return loadMailSettings();
}

export async function mayOpenEmail(me: Viewer): Promise<boolean> {
  return (await mailSettingsFor(me)).ok;
}
