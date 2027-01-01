import { type WebhookChange, type WebhookPart } from '../audit-webhooks.js';
import { type WebhookChanges, type WebhookRow } from './types.js';

export const hostOf = (url: string): string => new URL(url).host;
export const onOrOff = (isOn: boolean) => (isOn ? 'on' : 'off');

const isSameList = (one: readonly string[], other: readonly string[]): boolean =>
  [...one].sort().join() === [...other].sort().join();
const differs = <T>(now: T, asked: T | undefined): boolean => asked !== undefined && asked !== now;

/** What a save changes of an address. */
export function partsChanged(before: WebhookRow, asked: WebhookChanges): WebhookPart[] {
  const parts: Record<WebhookPart, boolean> = {
    address: differs(before.url, asked.moved?.url),
    events: asked.events !== undefined && !isSameList(before.events, asked.events),
    nameAndEmail: differs(before.withNameAndEmail, asked.withNameAndEmail),
    sending: differs(before.isOn, asked.isOn),
  };
  return (Object.keys(parts) as WebhookPart[]).filter((part) => parts[part]);
}

/** What the log keeps of a save: names, hosts, and what was turned on or off. */
export function recordOf(
  before: WebhookRow,
  after: WebhookRow,
  changed: WebhookPart[],
): WebhookChange {
  return {
    changed,
    webhookHost: hostOf(after.url),
    ...(changed.includes('address') && { previousWebhookHost: hostOf(before.url) }),
    ...(changed.includes('nameAndEmail') && { nameAndEmail: onOrOff(after.withNameAndEmail) }),
    ...(changed.includes('sending') && { sending: onOrOff(after.isOn) }),
  };
}
