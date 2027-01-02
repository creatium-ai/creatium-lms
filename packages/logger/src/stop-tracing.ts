import { setTimeout as sleep } from 'node:timers/promises';
import { type TracerProvider } from '@opentelemetry/sdk-trace';

const LIMIT_MS = 2000;

/**
 * Sends the spans that still wait, which are the last ones before a server stops. A collector that
 * is down or does not answer must not hold the stop: then they are lost, as they were before.
 */
export async function stopTracing(
  provider: Pick<TracerProvider, 'shutdown'> | undefined,
  limitMs = LIMIT_MS,
): Promise<void> {
  if (!provider) {
    return;
  }
  const sent = provider.shutdown().catch(() => undefined);
  await Promise.race([sent, sleep(limitMs, undefined, { ref: false })]);
}
