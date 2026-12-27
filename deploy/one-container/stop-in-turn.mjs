import { setTimeout as sleep } from 'node:timers/promises';

// Pages ask the API, and the API needs the files and Keycloak until its last answer. Docker gives
// a container ten seconds, which leaves the file store three of them to close.
const TURNS = [
  { names: ['caddy', 'web'], latestMs: 0 },
  { names: ['api'], latestMs: 3_000 },
  { names: ['files', 'keycloak'], latestMs: 7_000 },
];

/**
 * Tells each service to stop once all before it have ended, or at the latest at its time.
 * A service is its `name` and a promise that settles when it has `ended`.
 */
export async function stopInTurn(services, tell) {
  const begun = Date.now();
  const before = [];
  for (const { names, latestMs } of TURNS) {
    const latest = sleep(begun + latestMs - Date.now(), undefined, { ref: false });
    await Promise.race([Promise.all(before), latest]);
    for (const service of services.filter(({ name }) => names.includes(name))) {
      tell(service);
      before.push(service.ended);
    }
  }
}
