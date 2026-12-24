import { redirect } from 'next/navigation';
import { loadMe, type MeResult } from './_api/me';
import { LEARNER_HOME } from './(learner)/_ui/routes';
import { offersAdminArea } from './admin/_guard/two-step';
import { ADMIN_HOME } from './admin/_menu/menu';

const homeOf = (result: MeResult): string =>
  result.kind === 'ok' && !offersAdminArea(result.me) ? LEARNER_HOME : ADMIN_HOME;

/** The LMS's bare address: the admin area, unless who is signed in could only be turned away. */
export default async function RootPage(): Promise<never> {
  redirect(homeOf(await loadMe()));
}
