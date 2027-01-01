import type { AddonRead } from '@open-lms/contracts';
import { NEEDS_KEY, RENEW } from '../../webhooks/_copy';

export const OPEN = 'Add from a file';
export const CHOOSE = {
  title: 'Add a tool from a file',
  lead: 'An add-on is an outside tool that comes as one file from its maker. You see what it wants before anything is added. A newer file of one you have updates it.',
  label: 'Add-on file',
  hint: 'A .json file from the maker of the tool.',
  drop: 'Drag the file here',
  button: 'Choose file',
  type: 'Choose a .json file.',
  size: 'This file is too large for an add-on.',
} as const;

type Addon = Extract<AddonRead, { kind: 'addon' }>;
/** An update goes by the name the add-on has here. */
export const askTitle = ({ name, update }: Addon): string =>
  update ? `Update ${update.name}?` : `Add ${name}?`;
/** Who gets what is allowed: the hosts of its addresses, and not only what the file calls it. */
export function madeBy({ maker, domain, runsAt }: Addon): string {
  const isThere = runsAt
    .map((host) => host.replace(/:\d+$/, ''))
    .some((host) => host === domain || host.endsWith(`.${domain}`));
  const other = isThere ? '' : ` Its file calls it ${domain}, but it has no address there.`;
  return `Made by ${maker}. It runs at ${runsAt.join(', ')}.${other}`;
}
export const toldAt = (host: string): string => `It is sent to ${host}.`;

export const ASK = {
  always:
    'It opens in a new tab on the server of its maker. It always gets a random ID for each learner and the name of the course, and it sends back scores for its own lessons.',
  group: 'It also asks for this. Tick only what you allow.',
  nothing: 'It asks for nothing else.',
  events: 'Tell it about everyone in your organization',
  eventsHint:
    'It gets the random ID, the course and the time. If you also allow names or email addresses, it can tell who it is about.',
  nothingShared:
    'This server tells add-ons nothing about people, so it gets no more than that. Whoever runs your server can change that.',
  extras: 'Extra values it asks for',
  extrasHint: 'They are kept here and sent back to it each time it opens.',
  submit: 'Add tool',
  busy: 'Adding',
} as const;

/** Also said when the answer to an earlier try was lost, and its secret with it. */
const NEW_SECRET = `If you never got the secret of its webhook, go to Webhooks and choose ${RENEW.open}.`;

/** What is wrong with the chosen file, with what its maker has to know. */
export function fileProblem(read: Exclude<AddonRead, Addon>): string {
  if (read.kind === 'there') {
    return `You have this add-on already. It is called ${read.name}. ${NEW_SECRET}`;
  }
  if (read.kind === 'not_listed') {
    return `Your server does not allow this add-on. Ask whoever runs it to allow ${read.hosts.join(', ')}.`;
  }
  if (read.kind === 'not_https') {
    return `An add-on needs addresses that start with https://. Tell its maker to change: ${read.parts.join(', ')}.`;
  }
  const parts =
    read.parts.length > 0 ? ` Tell its maker to look at: ${read.parts.join(', ')}.` : '';
  return `This file is not an add-on we can use.${parts}`;
}

const NOT_REACHED =
  'The address of its webhook cannot be reached from the internet, so it was not added.';
/** Why it was not added, by what the API names. */
export const NOT_ADDED: Readonly<Record<string, string>> & { seen: string; other: string } = {
  there: `You have this add-on already. ${NEW_SECRET}`,
  seen: 'The add-on was changed since you chose the file. Nothing was updated. Choose the file again.',
  hosts: 'Your server no longer allows this add-on. Ask whoever runs it.',
  webhook: 'The address of its webhook is in your list of webhooks. Remove it there first.',
  limit:
    'You have as many webhooks as there can be. Remove one, or do not tick what it is told about everyone.',
  'body.url': NOT_REACHED,
  CONNECTOR_SECRETS_KEY: NEEDS_KEY,
  other: 'It was not added. Choose the file again.',
};

export const SECRET_LEAD =
  'Enter these at the tool, so that it knows your LMS. Copy the secret now: it is not shown again.';
