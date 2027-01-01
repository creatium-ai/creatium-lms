import { eq } from 'drizzle-orm';
import { policy, seedActor } from '../../__tests__/people.js';
import { seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import { seedLtiTool } from '../../__tests__/lti-seeds.js';
import { type PeopleActor } from '../../people/index.js';
import { webhookDeliveries } from '../../schema.js';
import { addWebhook, type WebhookEventName, type WebhookRow } from '../index.js';

export const EVERYTHING: WebhookEventName[] = [
  'person.enrolled',
  'course.completed',
  'certificate.given',
];
export const ADMINS = policy('roles');
const SECRET = { sealedKey: 'sealed', sealedWith: 'k1' };

export const add = (
  db: TestDb,
  actor: PeopleActor,
  events = EVERYTHING,
  url = `https://hooks.example.test/${crypto.randomUUID()}`,
  toolId?: string,
) =>
  addWebhook(db, actor, ADMINS, {
    ...{ id: crypto.randomUUID(), url, events },
    ...{ toolId, secret: SECRET, limit: 5 },
  });

/** A company, its admin, and one address that is told of everything or of some of it. */
export async function companyWithWebhook(db: TestDb, events = EVERYTHING) {
  const org = await seedOrganisation(db);
  const admin = await seedActor(db, org, 'it_admin');
  const made = await add(db, admin, events);
  if (typeof made === 'string') {
    throw new Error(made);
  }
  return { org, admin, webhook: made satisfies WebhookRow };
}

/** An outside tool of the company, and the address its maker is told at. */
export async function webhookOfTool(db: TestDb, admin: PeopleActor) {
  const tool = await seedLtiTool(db, admin.organisationId);
  const made = await add(db, admin, EVERYTHING, undefined, tool.id);
  if (typeof made === 'string') {
    throw new Error(made);
  }
  return { toolId: tool.id, webhookId: made.id };
}

export const messagesOf = (db: TestDb, organisationId: string) =>
  db
    .select()
    .from(webhookDeliveries)
    .where(eq(webhookDeliveries.organisationId, organisationId))
    .orderBy(webhookDeliveries.createdAt, webhookDeliveries.event);

export const eventsOf = async (db: TestDb, organisationId: string): Promise<string[]> =>
  (await messagesOf(db, organisationId)).map(({ event }) => event);
