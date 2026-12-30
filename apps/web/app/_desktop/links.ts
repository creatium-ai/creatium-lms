import { CompanySlug } from '@open-lms/contracts';
import { openLmsPath } from '../_lms/paths';

export const ADMIN_DOWNLOADS = '/admin/settings/general/desktop';
export const LEARNER_DOWNLOADS = '/settings/desktop';

export function desktopLink(address: string | null, desktop: string | null) {
  if (desktop !== 'admin' && desktop !== '1') {
    return null;
  }
  const slug = CompanySlug.safeParse(address);
  if (!slug.success) {
    return null;
  }
  return {
    signIn: '/' + slug.data + '/desktop/' + desktop,
    open: openLmsPath({ address: slug.data, desktop }),
  };
}
