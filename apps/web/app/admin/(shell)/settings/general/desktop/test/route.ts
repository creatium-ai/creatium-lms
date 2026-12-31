import { loadBrand } from '../../../../../../_api/brand';
import type { Me } from '../../../../../../_api/me';
import { checkRequest, downloadAnswer, downloadRefusal } from '../../../../../../_desktop/answer';
import { checkDownload, desktopHome, unavailable } from '../../../../../../_desktop/company';
import { downloadTest } from '../../../../../../_desktop/staging';
import { adminData, type DataRefusal, type RouteParams } from '../../../../../_guard/admin-data';

export const dynamic = 'force-dynamic';

async function testFile(query: URLSearchParams, me: Me) {
  const refusal = checkDownload(query, me);
  if (refusal) {
    return refusal;
  }
  const brand = await loadBrand();
  if (brand.isUnread) {
    return unavailable(403);
  }
  return downloadTest(query.get('build'), brand.name, await desktopHome(me.organisationId));
}

async function download(query: URLSearchParams, me: Me, _params: RouteParams, request: Request) {
  return downloadAnswer(request, await testFile(query, me), true);
}

function refuse({ kind }: DataRefusal, request: Request) {
  return kind === 'signed_out' ? downloadRefusal(request, kind, true) : unavailable(403);
}

export const GET = adminData('general', download, refuse, checkRequest);
