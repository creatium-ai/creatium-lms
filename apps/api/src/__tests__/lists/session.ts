import { decodeJwt } from 'jose';
import type { Actor, SignedInActor } from '../world.js';

// Leave time for the request to reach the verifier on a busy runner.
const RENEWAL_MARGIN_MS = 5_000;
const expiresAt = ({ token }: Actor): number => (decodeJwt(token).exp ?? 0) * 1000;

/** Keeps long list fixtures signed in as their original person, without replaying requests. */
export function keepListSession(actor: SignedInActor): Actor {
  let session = actor;
  let expires = expiresAt(session);
  let renewing: Promise<SignedInActor> | undefined;

  const current = async () => {
    if (Date.now() + RENEWAL_MARGIN_MS < expires) {
      return session;
    }
    renewing ??= session
      .signInAgain()
      .then((next) => {
        session = next;
        expires = expiresAt(next);
        return next;
      })
      .finally(() => {
        renewing = undefined;
      });
    return renewing;
  };

  return {
    id: actor.id,
    organisationId: actor.organisationId,
    get token() {
      return session.token;
    },
    call: async (...args) => (await current()).call(...args),
    upload: async (...args) => (await current()).upload(...args),
  };
}
