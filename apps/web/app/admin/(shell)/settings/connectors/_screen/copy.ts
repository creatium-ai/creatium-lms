import { UNREACHABLE } from '../../../people/_copy/reasons';
import type { ConnectorChange } from '../_actions/change';
import { isLost, type Source } from './sources';

const PROBLEMS: Readonly<Record<Exclude<ConnectorChange['kind'], 'done'>, string>> = {
  invalid: 'Enter the client ID and the client secret, without spaces.',
  client_id_too_long: 'Client ID is too long.',
  client_secret_too_long: 'Client secret is too long.',
  unknown_app:
    'This ID and secret do not belong to an app there. Check both, or make a new app, then try again.',
  broken_ready_made:
    'The ready-made app of this server does not work. Tell whoever runs the server, or use an app of your own.',
  refused: 'You can no longer change connectors. Ask another admin.',
  changed:
    'Someone else changed or removed this meanwhile, so nothing was done. Load the page again to see it as it is now.',
  signed_out: 'You were signed out, or your account changed. Load the page again.',
  unreachable: UNREACHABLE,
  failed: 'Something went wrong and nothing was changed. Try again.',
};

export const problemText = ({ kind }: ConnectorChange): string | null =>
  kind === 'done' ? null : PROBLEMS[kind];

const READS: ReadonlyMap<string, string> = new Map([
  ['google_drive', 'Names of files they opened lately'],
  ['onedrive', 'Names of files that changed lately'],
  ['notion', 'Names of pages they picked'],
  ['google_calendar', 'Names of their meetings'],
  ['outlook_calendar', 'Names of their meetings'],
  ['jira', 'Names of issues they have, made or watch'],
  ['linear', 'Names of issues assigned to them'],
  ['github', 'Names of issues and pull requests they are part of'],
  ['salesforce', 'Names of accounts and deals they viewed lately'],
  ['hubspot', 'Names of deals and companies they own'],
]);

export const readsText = ({ id }: Source): string => READS.get(id) ?? 'Names and links only';

const people = (count: number): string => `${count} ${count === 1 ? 'person' : 'people'}`;

export const usedBy = ({ people: count }: Source): string =>
  count === 0 ? 'Nobody yet' : people(count);

/** The admin can put it right with a new secret. A ready-made app has none that they can change. */
export const secretText = ({ refused, uses }: Source): string | null =>
  refused && uses === 'own' ? 'Check the secret' : null;

/** Said once a change to one that was on already is saved. Another app waits for its people. */
export const savedText = ({ name, refused, clientId }: Source, savedId: string): string =>
  refused && savedId.trim() === clientId
    ? `${name} is saved. It is tried again now. Reload this page in a minute to see if it works.`
    : `${name} is saved.`;

export const addedText = ({ name }: Source): string =>
  `${name} is added. Connect your own account to check that it works.`;

function againText(source: Source): string {
  if (source.uses !== 'ready_made') {
    return 'The client ID and secret are deleted too, so adding it again needs both, and people have to connect again.';
  }
  return isLost(source)
    ? 'This server has no app for it now, so turning it on again needs an app of your own.'
    : 'You can turn it on again at any time, but people then have to connect again.';
}

/** What removing it takes away, said before it is done. */
export function removeText(source: Source): string {
  const { name, people: count } = source;
  const accounts =
    count === 0
      ? 'Nobody has connected an account yet.'
      : `${people(count)} will be disconnected, and what was read from their accounts is deleted here.`;
  return `Learners will no longer see ${name}. ${accounts} ${againText(source)}`;
}
