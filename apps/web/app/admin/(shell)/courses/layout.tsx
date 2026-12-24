import type { ReactNode } from 'react';
import { loadMe } from '../../../_api/me';
import { decidePage } from '../../_guard/decide';
import { entryByKey } from '../../_menu/menu';
import { loadTakesPackages } from './_package/load-status';
import { PackagesStatus } from './_package/PackagesStatus';

/** Asks once for all course and library pages. Each page says itself why it cannot be opened. */
export default async function CoursesLayout({ children }: { children: ReactNode }) {
  const decision = decidePage(await loadMe(), entryByKey('courses'));
  if (decision.kind !== 'allow') {
    return children;
  }
  return <PackagesStatus takesPackages={await loadTakesPackages()}>{children}</PackagesStatus>;
}
