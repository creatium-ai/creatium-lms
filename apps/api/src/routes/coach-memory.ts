import { CoachMemory, CoachMemoryBody } from '@open-lms/contracts';
import {
  findCoachMemory,
  forgetCoachNotes,
  hasCoachNotes,
  setOwnCoachMemory,
  type Database,
  type Remembered,
} from '@open-lms/db';
import { type Principal } from '../auth/principal.js';
import { type Api } from '../http/route.js';
import { type CoachOrigins } from '../modules/coach-memory/origins.js';

const PATH = '/me/coach-memory';

const personOf = ({ organisationId, id: userId }: Principal): Remembered => ({
  organisationId,
  userId,
});

/** What coaches remember of the caller. No other route answers any of it, an admin's included. */
export function registerCoachMemoryRoutes(
  api: Api,
  db: () => Database,
  origins: CoachOrigins,
): void {
  const stateOf = async (person: Remembered): Promise<CoachMemory> => {
    const { company, learner } = await findCoachMemory(db(), person);
    const available = company && origins.size > 0;
    const canDelete = !available && (await hasCoachNotes(db(), person));
    return { available, isOn: learner, ...(canDelete && { hasNotes: true }) };
  };

  api.route({
    method: 'get',
    path: PATH,
    access: 'signed-in',
    response: CoachMemory,
    handler: ({ principal }) => stateOf(personOf(principal)),
  });

  /** Off also deletes what there is. On again starts empty. */
  api.route({
    method: 'put',
    path: PATH,
    access: 'signed-in',
    body: CoachMemoryBody,
    response: CoachMemory,
    handler: async ({ principal, body }) => {
      await setOwnCoachMemory(db(), personOf(principal), body.isOn);
      return stateOf(personOf(principal));
    },
  });

  /** Deletes what there is, and leaves memory as it is for the next session. */
  api.route({
    method: 'delete',
    path: PATH,
    access: 'signed-in',
    response: CoachMemory,
    handler: async ({ principal }) => {
      await forgetCoachNotes(db(), personOf(principal));
      return stateOf(personOf(principal));
    },
  });
}
