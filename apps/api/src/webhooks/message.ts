import { createHmac, randomBytes } from 'node:crypto';
import { WebhookMessage } from '@open-lms/contracts';
import { type TakenDelivery } from '@open-lms/db';
import { type SecretOwner } from '../modules/secrets/secret-box.js';

const SECRET_START = 'whsec_';
const SECRET_BYTES = 32;

/** What the other system checks each message with. Shown once, to the admin who made it. */
export const newWebhookSecret = (): string =>
  `${SECRET_START}${randomBytes(SECRET_BYTES).toString('base64')}`;

interface SecretPlace {
  organisationId: string;
  webhookId: string;
  url: string;
}

/** Sealed to its row and its address: with another address in the database it does not open. */
export const webhookSecretOwner = ({
  organisationId,
  webhookId,
  url,
}: SecretPlace): SecretOwner => ({
  organisationId,
  provider: webhookId,
  secretFor: 'webhook',
  sentTo: url,
});

type Told = Pick<
  TakenDelivery,
  'id' | 'event' | 'personId' | 'courseId' | 'courseTitle' | 'certificateId' | 'happenedAt'
>;

/** The body, the same at each try. Its shape refuses anything that has no place in a message. */
export function webhookBody(told: Told): string {
  const { id, event, happenedAt } = told;
  const message = WebhookMessage.parse({
    id,
    type: event,
    timestamp: happenedAt,
    data: {
      personId: told.personId ?? undefined,
      courseId: told.courseId ?? undefined,
      courseTitle: told.courseTitle ?? undefined,
      certificateId: told.certificateId ?? undefined,
    },
  });
  return JSON.stringify(message);
}

function signatureOf(signed: string, secret: string): string {
  const key = Buffer.from(secret.slice(SECRET_START.length), 'base64');
  return `v1,${createHmac('sha256', key).update(signed).digest('base64')}`;
}

/**
 * The headers of the Standard Webhooks convention, so that the other system can check a message
 * with a library it has. The time is that of the try: an old message sent again by somebody else
 * can be told from a late one. One signature for each secret: while the secret changes, the other
 * system may know the old one or the new one.
 */
export function webhookHeaders(
  { id, body, secrets }: { id: string; body: string; secrets: readonly string[] },
  now = Date.now(),
): Record<string, string> {
  const timestamp = String(Math.floor(now / 1000));
  const signed = `${id}.${timestamp}.${body}`;
  return {
    'content-type': 'application/json',
    'user-agent': 'open-lms-webhooks/1',
    'webhook-id': id,
    'webhook-timestamp': timestamp,
    'webhook-signature': secrets.map((secret) => signatureOf(signed, secret)).join(' '),
  };
}
