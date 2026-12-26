import type { MailSettings } from '@open-lms/contracts';
import { isChanged, keepParts, type Clash, type Part } from '../../../courses/_form/keep-parts';
import { hasNoLogin, providerOf, valuesOf, type MailDraft, type Values } from './account';
import type { MailAction } from './change';
import { MEANWHILE as C } from './copy';

/** The form after someone else's change, and what to say about it. */
export interface Meanwhile extends MailDraft {
  message: string;
}

/** Spaces around what was typed are not stored, but for those of a password. */
const stored = (values: Values, field: keyof Values): string =>
  field === 'password' ? values[field] : values[field].trim();
const sameOnceStored = (fields: readonly (keyof Values)[]) => (one: Values, other: Values) =>
  fields.every((field) => stored(one, field) === stored(other, field));

const part = (fields: Part<Values>['fields'], rest: Pick<Part<Values>, 'label' | 'say'>) => ({
  ...rest,
  fields,
  isSame: sameOnceStored(fields),
});

/** One thing on the form: a password typed for one server must never go to another. */
const ACCOUNT = part(['host', 'port', 'username', 'password'], {
  label: 'Account',
  say: ({ host, port, username }) => C.account(`${host}, port ${port}`, username),
});
const PARTS: readonly Part<Values>[] = [
  ACCOUNT,
  part(['fromName'], { label: 'Sender name', say: ({ fromName }) => C.quoted(fromName) }),
  part(['fromAddress'], { label: 'Sender address', say: ({ fromAddress }) => fromAddress }),
];

/** What is new in the settings, and what that means for the form. */
function sayChanges(
  before: readonly Values[],
  typed: Values,
  now: Values,
  clashes: Clash[],
): string[] {
  const password = typed.password ? [C.password] : [];
  if (clashes.length === 0) {
    return [...password, C.look];
  }
  const hasOthers = PARTS.some(
    (one) => !isChanged(before, typed, one) && isChanged(before, now, one),
  );
  const named = clashes.map(({ label, theirs }) => `${label} is now ${theirs}.`);
  return [...named, ...(hasOthers ? [C.others] : []), ...password, C.decide];
}

/**
 * Puts what was typed on the settings as they are `now`. Nothing is saved by it. Each `lost` save
 * may have been stored, so an old value put back after one was typed as well.
 */
export function withTheirs(
  { settings, provider, values }: MailDraft,
  now: MailSettings,
  what: MailAction['do'],
  company: string,
  lost: readonly Values[],
): Meanwhile {
  if (!now.settings) {
    const needsPassword = !values.password && !hasNoLogin(provider, values);
    const message = `${C.lead('removed', what)} ${C.setUpAgain(needsPassword)}`;
    return { settings: now, provider, values, message };
  }
  const was = valuesOf(settings.settings, undefined, company);
  const theirs = valuesOf(now.settings, undefined, company);
  const before = [was, ...lost];
  const kept = keepParts(was, values, theirs, PARTS, lost);
  return {
    settings: now,
    provider: isChanged(before, values, ACCOUNT) ? provider : providerOf(now.settings),
    values: kept.values,
    message: [C.lead('changed', what), ...sayChanges(before, values, theirs, kept.clashes)].join(
      ' ',
    ),
  };
}
