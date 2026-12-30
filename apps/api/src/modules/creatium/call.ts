import { type CreatiumCheckResult } from '@open-lms/contracts';
import { z } from 'zod';

export type CreatiumProblem = Exclude<CreatiumCheckResult['result'], 'ok'>;

/** Why Creatium gave no answer. It has none of Creatium's own words, which could repeat the key. */
export class CreatiumError extends Error {
  constructor(
    readonly reason: CreatiumProblem,
    readonly status?: number,
  ) {
    super(`Creatium: ${reason}`);
    this.name = 'CreatiumError';
  }
}

const REASONS: Readonly<Record<number, CreatiumProblem>> = {
  401: 'key_refused',
  402: 'limit_reached',
  403: 'no_access',
  429: 'limit_reached',
};

const Answer = z.object({ ok: z.literal(true), data: z.unknown() });

export interface CreatiumCall {
  address: string;
  key: string;
  timeoutMs: number;
  fetch?: typeof fetch;
}

/** One read from Creatium: no retry, no redirect, and an end to the wait. */
export async function readCreatium(
  path: string,
  { address, key, timeoutMs, fetch: send = fetch }: CreatiumCall,
): Promise<unknown> {
  let response: Response;
  try {
    response = await send(`${address}${path}`, {
      headers: { 'x-api-key': key, accept: 'application/json' },
      // A redirect would carry the key to an address nobody chose.
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new CreatiumError('unreachable');
  }
  if (!response.ok) {
    throw new CreatiumError(REASONS[response.status] ?? 'unreachable', response.status);
  }
  // Something between here and Creatium, such as a proxy's sign-in page, can also answer 200.
  const answer = Answer.safeParse(await response.json().catch(() => undefined));
  if (!answer.success) {
    throw new CreatiumError('unreachable', response.status);
  }
  return answer.data.data;
}
