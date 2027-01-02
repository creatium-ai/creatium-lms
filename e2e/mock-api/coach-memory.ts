// What coaches remember of the signed-in person: `/me/coach-memory`, by the real API's rules.
import { CoachMemoryBody } from '@open-lms/contracts';
import { NOT_VALID, type Answer } from './learning.ts';
import type { Session } from './sessions.ts';

export const readCoachMemory = ({ coachMemory }: Session): Answer => ({
  ok: true,
  body: coachMemory,
});

export function switchCoachMemory(session: Session, input: unknown): Answer {
  const body = CoachMemoryBody.safeParse(input);
  if (!body.success) {
    return NOT_VALID;
  }
  session.coachMemory = { ...session.coachMemory, isOn: body.data.isOn };
  return readCoachMemory(session);
}
