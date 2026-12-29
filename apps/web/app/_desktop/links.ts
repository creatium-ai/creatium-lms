import { CompanySlug } from '@open-lms/contracts';
import { openLmsPath } from '../_lms/paths';

export const ADMIN_DOWNLOADS = '/admin/settings/general/desktop';
export const LEARNER_DOWNLOADS = '/settings/desktop';

export function desktopOpenPath(address: string | null, desktop: string | null) {
  if (desktop !== 'admin' && desktop !== '1') {
    return null;
  }
  const slug = CompanySlug.safeParse(address);
  return slug.success ? openLmsPath({ address: slug.data, desktop }) : null;
}
