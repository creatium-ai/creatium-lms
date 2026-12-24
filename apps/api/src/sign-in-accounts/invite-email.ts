import { type InvitedPerson } from '../invites/accounts.js';
import { type AdminCall } from './admin-api.js';
import { ensureRole, holdsRole } from './roles.js';
import { type AccountSettings } from './settings.js';
import { type Account, findAccount, hasWayIn } from './users.js';

export const EMAIL_INVITE_ROLE = 'lms-email-invite';

/** A Location is evidence of which user was created, never a URL to fetch. */
function createdId(settings: AccountSettings, location: string): string | undefined {
  const users = '/admin/realms/' + encodeURIComponent(settings.realm) + '/users/';
  const address = URL.parse(location, settings.baseUrl);
  if (!address || address.search || address.hash) {
    return undefined;
  }
  const prefix = new URL(settings.baseUrl + users).pathname;
  if (!address.pathname.startsWith(prefix)) {
    return undefined;
  }
  const id = address.pathname.slice(prefix.length);
  return /^[a-zA-Z0-9_-]+$/.test(id) ? id : undefined;
}

function inviteProfile(email: string) {
  const local = email.split(/[@+]/, 1)[0] ?? '';
  const names =
    local
      .match(/\p{L}[\p{L}\p{M}]*/gu)
      ?.map((word) => word.charAt(0).toUpperCase() + word.slice(1)) ?? [];
  const [firstName, ...rest] = names;
  return { firstName, lastName: rest.join(' ') || undefined };
}

export function emailInvite(call: AdminCall, settings: AccountSettings, person: InvitedPerson) {
  if (!settings.inviteEmailCode || person.secondStep || person.methods?.emailCode === false) {
    return undefined;
  }
  return {
    profile: inviteProfile(person.email),
    async afterCreate(location: string): Promise<void> {
      const id = createdId(settings, location);
      if (!id) {
        return;
      }
      const account = await findAccount(call, person.email);
      if (
        account?.id === id &&
        account.verifiedLocalCandidate &&
        !(await hasWayIn(call, account))
      ) {
        await ensureRole(call, id, EMAIL_INVITE_ROLE);
      }
    },
  };
}

/** Only used once the credential, directory and external identity checks have all returned false. */
export async function emailReady(
  call: AdminCall,
  settings: AccountSettings,
  person: InvitedPerson,
  account: Account,
): Promise<boolean> {
  return Boolean(
    settings.inviteEmailCode &&
    person.methods?.emailCode !== false &&
    !person.secondStep &&
    account.verifiedLocalCandidate &&
    (await holdsRole(call, account.id, EMAIL_INVITE_ROLE)),
  );
}
