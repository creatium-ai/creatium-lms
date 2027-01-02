import { initTracing, stopTracing } from '@open-lms/logger';

// Preloaded with `node --import`; index.ts also imports it as a fallback for runs without the preload.
const tracing = initTracing({ serviceName: 'open-lms-api' });

/** Sends the last spans when the API stops. Does nothing where no collector is set. */
export const endTracing = (): Promise<void> => stopTracing(tracing);
