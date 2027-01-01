import { type webhookEndpoints } from '../schema.js';

export type WebhookRow = typeof webhookEndpoints.$inferSelect;

/** The sealed columns. What is in them belongs to one company and one address. */
export type WebhookSecrets = Pick<
  WebhookRow,
  'sealedSecret' | 'sealedWith' | 'oldSealedSecret' | 'oldSealedWith' | 'oldSecretUntil'
>;
export type NewWebhookSecret = Pick<WebhookSecrets, 'sealedSecret' | 'sealedWith'>;

export interface NewWebhook
  extends Pick<WebhookRow, 'id' | 'url' | 'events' | 'withNameAndEmail'>, NewWebhookSecret {
  /** The most one company may have. */
  limit: number;
}

/** One webhook as its sender saw it. */
export interface SeenWebhook {
  id: string;
  revision: number;
}

export interface WebhookChanges extends Partial<
  Pick<WebhookRow, 'events' | 'withNameAndEmail' | 'isOn'>
> {
  /** Another address, with the secrets sealed again for it. */
  moved?: Pick<WebhookRow, 'url'> & WebhookSecrets;
}

/** `changed`: somebody else changed it meanwhile. */
export type WebhookRefusal = 'not_allowed' | 'not_found' | 'too_many' | 'changed' | 'busy';
export interface WebhookRefused {
  ok: false;
  refused: WebhookRefusal;
}
export type WebhookOutcome = { ok: true; webhook: WebhookRow } | WebhookRefused;
