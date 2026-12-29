import { loadBrand } from '../../../../../../_api/brand';
import { downloadAnswer } from '../../../../../../_desktop/answer';
import { isSameOrigin } from '../../../../../../learner-api/learner-route';
import { checkDownload, desktopHome, unavailable } from '../../../../../../_desktop/company';
import { downloadTest } from '../../../../../../_desktop/staging';
import { adminData } from '../../../../../_guard/admin-data';

export const dynamic = 'force-dynamic';

const download = adminData(
  'general',
  async (query, me) => {
    const refusal = checkDownload(query, me);
    if (refusal) {
      return refusal;
    }
    const brand = await loadBrand();
    if (brand.isUnread) {
      return unavailable(403);
    }
    return downloadTest(brand.name, await desktopHome(me.organisationId));
  },
  () => unavailable(403),
);

export async function GET(request: Request) {
  if (request.method !== 'GET' || !isSameOrigin(request)) {
    return unavailable(403);
  }
  return downloadAnswer(request, await download(request), true);
}
