import { type PeopleActor, type PeoplePolicy } from '../../people/types.js';
import { policy } from '../../__tests__/people.js';
import { type TestDb } from '../../__tests__/test-db.js';
import { addWebhook } from '../change.js';
import { type NewWebhook, type WebhookRow } from '../types.js';

/** Whoever may change the company's settings: in these tests an IT admin. */
export const RULES: PeoplePolicy = {
  ...policy('people'),
  mayAct: (roles) => roles.includes('it_admin'),
};
export const LIMIT = 3;
export const URL_ONE = 'https://hooks.example.test/one?key=private';

export const newWebhook = (more: Partial<NewWebhook> = {}): NewWebhook => ({
  id: crypto.randomUUID(),
  url: URL_ONE,
  events: ['course.completed'],
  withNameAndEmail: false,
  sealedSecret: 'sealed-first',
  sealedWith: 'a-key',
  limit: LIMIT,
  ...more,
});

export async function madeWebhook(
  db: TestDb,
  actor: PeopleActor,
  more: Partial<NewWebhook> = {},
): Promise<WebhookRow> {
  const made = await addWebhook(db, actor, RULES, newWebhook(more));
  if (!made.ok) {
    throw new Error(made.refused);
  }
  return made.webhook;
}
