import type { ConnectorState } from '@open-lms/contracts';
import { UNSURE_MESSAGE } from '../../_ui/lost-answer';
import type { ClientFailure } from '../_client/learner-api';
import { mayBeSaved } from '../_client/may-be-saved';
import type { Connector } from '../_learning/model';

const ABOUT: Readonly<Record<string, string>> = {
  google_drive:
    'Reads the names and links of files you opened in the last 90 days, never what is in them.',
  onedrive:
    'Reads the names and links of files that changed in the last 90 days, never what is in them.',
  notion: 'Reads the names and links of the pages you pick, never what is in them.',
  google_calendar: 'Reads the names and links of your meetings, never who is in them.',
  outlook_calendar: 'Reads the names and links of your meetings, never who is in them.',
  jira: 'Reads the names and links of issues you have, made or watch.',
  linear: 'Reads the names and links of issues assigned to you.',
  github: 'Reads the names and links of issues and pull requests you are part of.',
  salesforce: 'Reads the names and links of accounts and deals you viewed lately.',
  hubspot: 'Reads the names and links of deals and companies you own.',
};
const ABOUT_ANY = 'Reads names and links only, never what is in them.';

const aboutOf = (provider: string): string =>
  Object.hasOwn(ABOUT, provider) ? (ABOUT[provider] ?? ABOUT_ANY) : ABOUT_ANY;

/** The state in which all is well. */
export const CONNECTED = 'Connected';

/** The pictures in `public/connectors`. A theme draws something else for the others. */
const LOGOS: ReadonlySet<string> = new Set([
  'google_drive',
  'onedrive',
  'notion',
  'google_calendar',
  'outlook_calendar',
  'jira',
  'linear',
  'github',
  'salesforce',
  'hubspot',
]);
const logoOf = (provider: string): string =>
  `/connectors/${provider.replace('_calendar', '-calendar')}.svg`;

/** How a connection is doing, in the learner's words. */
function statusOf(item: ConnectorState): Pick<Connector, 'state' | 'detail'> {
  const { name, status, problem, records, coachesMayUse } = item;
  switch (status) {
    case 'not_connected':
      return { state: null, detail: null };
    case 'syncing':
      return { state: 'Reading', detail: 'The first read takes a minute or two.' };
    case 'connected':
      return {
        state: CONNECTED,
        detail: `${records} ${records === 1 ? 'name' : 'names'} kept, ${coachesMayUse ? 'for you and your coaches' : 'shown to you only'}.`,
      };
    case 'needs_reconnecting':
      return {
        state: 'Needs you',
        detail: `${name} no longer lets this app in. Connect again to keep it up to date.`,
      };
    case 'failed':
      return {
        state: 'Not up to date',
        detail:
          problem === 'app_refused'
            ? `${name} is not set up correctly here. Tell your admin.`
            : 'The last read did not work. It is tried again by itself.',
      };
  }
}

/** One of the person's own accounts, as the API tells it, in the shape every theme draws. */
export const connectorOf = (item: ConnectorState): Connector => ({
  id: item.provider,
  name: item.name,
  text: aboutOf(item.provider),
  logo: LOGOS.has(item.provider) ? logoOf(item.provider) : null,
  connected: item.status !== 'not_connected',
  reconnect: item.status === 'needs_reconnecting',
  reading: item.status === 'syncing',
  coachesMayUse: item.status === 'not_connected' ? null : item.coachesMayUse,
  ...statusOf(item),
});

export const notConnected = (item: Connector): Connector => ({
  ...item,
  connected: false,
  reconnect: false,
  reading: false,
  coachesMayUse: null,
  state: null,
  detail: null,
});

/** Why a click did not work. The API's own words never reach the page, so these stand for them. */
export function startFailure({ code }: ClientFailure, name: string): string {
  return code === 'not_found'
    ? `${name} can no longer be connected here. Ask your admin.`
    : `${name} could not be opened. Try again.`;
}

/** Said above the Connect buttons, so that connecting is a yes. Its version is COACHES_NOTICE. */
export const COACHES_LINE =
  'Once connected, coaches and roleplays may use the names and links. You can turn this off.';

/** The switch on a connected account. */
export const COACHES_SWITCH = 'Coaches and roleplays may use these';
export const coachesSaid = (name: string, allowed: boolean): string =>
  allowed
    ? `Coaches and roleplays may use ${name}.`
    : `Coaches and roleplays no longer use ${name}.`;

/** Why a change of an account did not work: `refused`, unless it may have been made. */
const whyNot = (failure: ClientFailure, refused: string): string =>
  mayBeSaved(failure) ? UNSURE_MESSAGE : refused;

export const shareFailure = (failure: ClientFailure): string =>
  whyNot(failure, 'That was not saved. Try again.');

export const removeFailure = (failure: ClientFailure, name: string): string =>
  whyNot(failure, `${name} could not be disconnected. Try again.`);

/** Said to someone who came back without having finished at the provider. */
export const notFinished = (name: string): string =>
  `${name} was not connected. If ${name} showed an error, tell your admin: the app at ${name} needs a fix.`;

/** Said when the provider itself sent them back with an error. */
export const refusedBy = (name: string | null): string =>
  name === null
    ? 'The sign-in was refused, so nothing was connected. Tell your admin: the app there needs a fix.'
    : `${name} refused the sign-in, so nothing was connected. Tell your admin: the app at ${name} needs a fix.`;

export function finishFailure({ code }: ClientFailure): string {
  switch (code) {
    case 'validation_failed':
      return 'The sign-in was not finished, or took too long. Connect again, and allow everything it asks for.';
    case 'conflict':
      return 'The sign-in is not set up correctly here. Tell your admin.';
    case 'not_found':
      return 'This account can no longer be connected here. Ask your admin.';
    default:
      return 'We could not reach your account just now. Wait a minute, then connect again.';
  }
}
