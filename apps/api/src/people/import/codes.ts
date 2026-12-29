import { sql } from 'drizzle-orm';
import {
  IMPORT_LIMITS,
  needsCode,
  type ImportCodeLeft,
  type ImportSignInCode,
  type Role,
  type SignInCode,
} from '@open-lms/contracts';
import { clearPendingImportCodes, signInIdOf, type AddedPerson, type Database } from '@open-lms/db';
import { adminMfaRequired } from '../../auth/settings.js';
import { type Log } from '../../http/request-context.js';
import { leftByHand, signInCodeFor, type CodeSetup } from '../sign-in-code.js';

const AT_ONCE = 5;
const BY_HAND: ImportCodeLeft['state'][] = ['check_device', 'unconfirmed'];

export interface ImportDeps {
  db: Database;
  setup: CodeSetup;
  log: Log;
}

type Holder = AddedPerson & { role: Role };
type State = SignInCode['state'];

export const importCodeProvider = ({ accounts }: CodeSetup) =>
  adminMfaRequired(process.env) ? accounts.codeLater : undefined;

/** A timeout can hide a successful change. Leave it for inspection, never replay it. */
async function clearAnswered(
  { db, log }: ImportDeps,
  organisationId: string,
  states: Map<string, State>,
) {
  const ids = [...states].flatMap(([id, state]) => (state === 'unconfirmed' ? [] : [id]));
  if (!ids.length) {
    return;
  }
  try {
    await db.transaction(async (tx) => {
      // A locked check must not delay the already committed import or its provider results.
      await tx.execute(sql`set local statement_timeout = '2s'`);
      await clearPendingImportCodes(tx, organisationId, ids);
    });
  } catch {
    // The people are committed and the provider has answered. Keep the original result.
    log({ level: 'warn', msg: 'import sign-in checks could not be cleared', count: ids.length });
  }
}

const holdsCodeRole = (person: AddedPerson): person is Holder =>
  person.role !== undefined && needsCode(person.role);

/** One person, within what is left of the time for all of them. */
async function stateOf(
  { db, setup, log }: ImportDeps,
  organisationId: string,
  { id: personId, email, role }: Holder,
  ms: number,
): Promise<State> {
  if (ms <= 0) {
    leftByHand(log, personId, 'unconfirmed');
    return 'unconfirmed';
  }
  const signInId = () => signInIdOf(db, organisationId, personId);
  const given = { personId, email, role, signInId };
  const code = await signInCodeFor({ ...setup, accountTimeoutMs: ms }, log, given);
  return code?.state ?? 'unconfirmed';
}

function answer(serverRole: string, holders: readonly Holder[], states: Map<string, State>) {
  const inState = (state: State) => holders.filter(({ id }) => states.get(id) === state);
  const left = BY_HAND.flatMap((state) =>
    inState(state).map(({ id, email, displayName }) => ({ id, email, displayName, state })),
  );
  const people = left.slice(0, IMPORT_LIMITS.codesShown);
  return {
    serverRole,
    asked: inState('asked').length,
    noAccount: inState('no_account').length,
    people,
    more: left.length - people.length,
  };
}

/**
 * After an import is saved: has the sign-in server ask those given a role that needs a one-time
 * code for one, a few at a time. The people are in already, so nothing here refuses them. Whoever
 * is not reached in the time for all of them comes back as `unconfirmed`.
 */
export async function codesForImport(
  deps: ImportDeps,
  organisationId: string,
  added: readonly AddedPerson[],
): Promise<ImportSignInCode | undefined> {
  const { accountTimeoutMs, accountBatchTimeoutMs } = deps.setup;
  const provider = importCodeProvider(deps.setup);
  if (!provider) {
    return undefined;
  }
  const holders = added.filter(holdsCodeRole);
  const deadline = Date.now() + accountBatchTimeoutMs;
  const states = new Map<string, State>();
  const queue = [...holders];
  const work = async (): Promise<void> => {
    for (let holder = queue.shift(); holder; holder = queue.shift()) {
      const ms = Math.min(deadline - Date.now(), accountTimeoutMs);
      states.set(holder.id, await stateOf(deps, organisationId, holder, ms));
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  await clearAnswered(deps, organisationId, states);
  return answer(provider.serverRole, holders, states);
}
