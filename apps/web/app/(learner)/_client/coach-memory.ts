import { CoachMemory } from '@open-lms/contracts';
import { callLearnerApi, type ClientResult } from './learner-api';

/** Turns coach memory on or off for me. Off deletes what there is. */
export const switchCoachMemory = (isOn: boolean): Promise<ClientResult<CoachMemory>> =>
  callLearnerApi({ method: 'POST', path: '/me/coach-memory', body: { isOn }, shape: CoachMemory });

export const deleteCoachMemory = (): Promise<ClientResult<CoachMemory>> =>
  callLearnerApi({ method: 'DELETE', path: '/me/coach-memory', shape: CoachMemory });
