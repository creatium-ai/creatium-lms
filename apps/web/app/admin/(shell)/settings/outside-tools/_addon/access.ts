import {
  cutToAsks,
  LTI_FIELDS,
  WEBHOOK_EVENTS,
  type AddonAccess,
  type AddonRead,
  type LtiField,
  type WebhookEvent,
} from '@open-lms/contracts';

/** Nothing is allowed until the admin ticks it. */
export const NOTHING: AddonAccess = { fields: [], roster: 'off', events: [] };

/** What is ticked at first. For an update that is what it has already, as far as it still asks. */
export function firstTicks(addon: Extract<AddonRead, { kind: 'addon' }>): AddonAccess {
  const { update, asks, needsKey } = addon;
  const ticks = update ? cutToAsks(update.has, asks) : NOTHING;
  return needsKey ? { ...ticks, events: [] } : ticks;
}

const turned = <T extends string>(order: readonly T[], now: readonly T[], one: T, isOn: boolean) =>
  order.filter((each) => (each === one ? isOn : now.includes(each)));

export const withField = (now: AddonAccess, field: LtiField, isOn: boolean): AddonAccess => ({
  ...now,
  fields: turned(LTI_FIELDS, now.fields, field, isOn),
});

export const withEvent = (now: AddonAccess, event: WebhookEvent, isOn: boolean): AddonAccess => ({
  ...now,
  events: turned(WEBHOOK_EVENTS, now.events, event, isOn),
});

export const asksNothing = ({ fields, roster, events }: AddonAccess): boolean =>
  fields.length + events.length === 0 && roster === 'off';
