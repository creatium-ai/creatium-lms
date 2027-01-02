import { MyTimeZone } from '@open-lms/contracts';
import { callLearnerApi, type ClientResult } from './learner-api';

/** The time zone this browser is in, for the day on the person's certificates. */
export const saveMyTimeZone = (timeZone: string): Promise<ClientResult<MyTimeZone>> =>
  callLearnerApi({ method: 'POST', path: '/me/time-zone', body: { timeZone }, shape: MyTimeZone });
