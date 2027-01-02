import type { AddonAccess, AddonChange, AddonUpdate } from '@open-lms/contracts';
import { EVENT_LABELS } from '../../webhooks/_copy';
import { ALLOWED } from '../_copy/form';
import { asksNothing } from './access';

export const UPDATE = {
  choose: 'Choose the new file from its maker. You see what it changes before anything is updated.',
  stays: 'Its name here, its lessons and its scores stay as they are.',
  changes: 'What changes',
  submit: 'Update tool',
  busy: 'Updating',
} as const;
export const updateTitle = (name: string): string => `Update ${name}`;

const OLD_WEBHOOK = 'The old one goes, with the messages that still wait for it.';
const CHANGES: Readonly<Record<AddonChange, string>> = {
  maker: 'It names another maker.',
  addresses: 'It opens at other addresses.',
  key: 'It proves who it is with another key.',
  values: 'Its extra values become those in the file, also where you changed them.',
  look: 'Its description or its icon is another one.',
  webhook_address: `What it is told goes to another address. ${OLD_WEBHOOK}`,
  webhook_gone: 'It is told nothing more about everyone. Messages that still wait are deleted.',
};

const PEOPLE: Readonly<Record<AddonAccess['roster'], readonly string[]>> = {
  off: [],
  names: ['Who is in a course'],
  emails: ['Who is in a course, with their email addresses'],
};
const ONLY_EMAILS = ['Email addresses of who is in a course'];

/** One after the other, by the words of its ticks. */
const named = ({ fields, roster, events }: AddonAccess, people = PEOPLE[roster]): string =>
  [
    ...ALLOWED.filter(({ field }) => fields.includes(field)).map(({ label }) => label),
    ...people,
    ...events.map((event) => EVENT_LABELS[event]),
  ].join(', ');

/** Said above all else: this is why the admin is asked again. */
export const wantsMore = ({ wants }: AddonUpdate): string | null =>
  asksNothing(wants)
    ? null
    : `It now asks for more: ${named(wants)}. It gets none of it unless you tick it.`;

/** The same with the hosts that are new. */
const changeLine = (change: AddonChange, { opensAt, keyAt, toldAt }: AddonUpdate): string => {
  const named: Partial<Record<AddonChange, string | false>> = {
    addresses: !!opensAt && `It opens at other addresses: ${opensAt.join(', ')}.`,
    key: !!keyAt && `It proves who it is with another key, at ${keyAt}.`,
    webhook_address:
      !!toldAt && `What it is told goes to another address, at ${toldAt}. ${OLD_WEBHOOK}`,
  };
  return named[change] || CHANGES[change];
};

const stayLine = (staying: number): string =>
  staying === 1
    ? '1 lesson or library item stays at the address it was chosen with.'
    : `${staying} lessons or library items stay at the address they were chosen with.`;

/** `lost`: what it has and no longer asks for. `keepsPeople`: it still asks who is in a course. */
export function changeLines(
  update: AddonUpdate,
  lost: AddonAccess,
  keepsPeople: boolean,
): string[] {
  const people = lost.roster !== 'off' && keepsPeople ? ONLY_EMAILS : PEOPLE[lost.roster];
  return [
    ...update.changes.map((change) => changeLine(change, update)),
    ...(update.staying ? [stayLine(update.staying)] : []),
    ...(asksNothing(lost)
      ? []
      : [`It no longer asks for this, and loses it: ${named(lost, people)}.`]),
  ];
}
