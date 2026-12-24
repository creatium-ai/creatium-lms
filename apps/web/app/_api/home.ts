import { LEARNER_HOME } from '../(learner)/_ui/routes';
import { offersAdminArea } from '../admin/_guard/two-step';
import { ADMIN_HOME } from '../admin/_menu/menu';
import type { MeResult } from './me';

/** The admin area, unless who is signed in could only be turned away. */
export const homeOf = (result: MeResult): string =>
  result.kind === 'ok' && !offersAdminArea(result.me) ? LEARNER_HOME : ADMIN_HOME;
