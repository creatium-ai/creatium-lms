import { randomUUID } from 'node:crypto';
import { type WebhookWithSecret } from '@open-lms/contracts';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';
import { type Resolve } from '../../lti/guarded-request.js';
import { secretBox } from '../../modules/secrets/secret-box.js';
import { type Webhooks } from '../settings.js';

export const WEBHOOKS = '/admin/webhooks';
export const HOOK_URL = 'https://hooks.example.test/one?key=private-part';
export const INSTALL_KEY = Buffer.alloc(32, 7);

/** A name server that knows every name, at this address. */
export const allAt = (address: string): Resolve =>
  ((_host: string, _options: object, done: (e: null, found: object[]) => void) =>
    done(null, [{ address, family: 4 }])) as Resolve;

export const webhooksOn = (more: Partial<Webhooks> = {}): Webhooks => ({
  box: secretBox(INSTALL_KEY),
  rules: { allowThisMachine: false },
  // No test reaches a server outside this machine.
  resolve: allAt('169.254.169.254'),
  ...more,
});

export const openWebhookWorld = (more: Partial<Webhooks> = {}): Promise<World> =>
  openWorld({ webhooks: webhooksOn(more) });

/** Adds an address as this admin. */
export async function added(admin: Actor, more: object = {}): Promise<WebhookWithSecret> {
  const body = { url: HOOK_URL, events: ['course.completed'], ...more };
  const made = await admin.call('post', WEBHOOKS, body);
  if (made.status !== 201) {
    throw new Error(`not added: ${made.status} ${made.text}`);
  }
  return made.body as WebhookWithSecret;
}

export const pathOf = (id: string = randomUUID(), rest = ''): string => `${WEBHOOKS}/${id}${rest}`;
