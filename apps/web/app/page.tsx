import { redirect } from 'next/navigation';
import { homeOf } from './_api/home';
import { loadMe } from './_api/me';

/** The LMS's bare address leads to the person's own home. */
export default async function RootPage(): Promise<never> {
  redirect(homeOf(await loadMe()));
}
