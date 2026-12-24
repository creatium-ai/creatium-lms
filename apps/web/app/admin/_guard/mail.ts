import 'server-only';
import type { Permission } from '@open-lms/contracts';
import { loadMailSettings } from '../../_api/mail';

/** The API checks whether this install can change its own mail settings. */
export async function mayOpenEmail(me: { permissions: readonly Permission[] }): Promise<boolean> {
  return me.permissions.includes('platform.manage') && (await loadMailSettings()).ok;
}
