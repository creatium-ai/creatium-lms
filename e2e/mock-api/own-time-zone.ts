// `PUT /me/time-zone`: the zone of the person's browser, by the real API's rules.
import { MyTimeZone } from '@open-lms/contracts';
import { NOT_VALID, type Answer } from './learning.ts';

export function keepOwnTimeZone(input: unknown): Answer {
  const body = MyTimeZone.safeParse(input);
  return body.success ? { ok: true, body: body.data } : NOT_VALID;
}
