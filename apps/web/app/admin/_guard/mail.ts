import 'server-only';
import { loadMailSettings } from '../../_api/mail';
import type { Me } from '../../_api/me';

/** The API checks whether this install can change its own mail settings. */
export async function mayOpenEmail(me: Me): Promise<boolean> {
  return me.permissions.includes('platform.manage') && (await loadMailSettings()).ok;
}
