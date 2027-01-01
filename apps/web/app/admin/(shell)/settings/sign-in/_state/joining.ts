import 'server-only';
import type { CompanyRegistration, Permission, WaitingToJoinList } from '@open-lms/contracts';
import { fetchRegistration, fetchWaiting } from '../../../../../_api/company-registration';

export interface JoiningView {
  /** Null when it could not be read. */
  settings: CompanyRegistration | null;
  waiting: WaitingToJoinList;
}

const NOBODY: WaitingToJoinList = { items: [], total: 0 };

/** Who may join by themselves, and who waits for a yes. Null for a person who may not decide. */
export async function loadJoining(permissions: readonly Permission[]): Promise<JoiningView | null> {
  if (!permissions.includes('platform.manage')) {
    return null;
  }
  const [settings, waiting] = await Promise.all([
    fetchRegistration(),
    permissions.includes('people.manage') ? fetchWaiting() : null,
  ]);
  return {
    settings: settings.ok ? settings.data : null,
    waiting: waiting?.ok ? waiting.data : NOBODY,
  };
}
