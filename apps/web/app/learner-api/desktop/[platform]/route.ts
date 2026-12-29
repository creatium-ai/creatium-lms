import { loadBrand } from '../../../_api/brand';
import { loadMe } from '../../../_api/me';
import { downloadAnswer } from '../../../_desktop/answer';
import { checkDownload, desktopHome, unavailable } from '../../../_desktop/company';
import { fromMirror } from '../../../_desktop/mirror';
import { release } from '../../../_desktop/release';
import { decidePage } from '../../../admin/_guard/decide';
import { entryByKey } from '../../../admin/_menu/menu';
import { isSameOrigin } from '../../learner-route';

export const dynamic = 'force-dynamic';

function supported(platform: string) {
  return platform === 'windows' || platform === 'apple' || platform === 'intel';
}

async function downloadBrand(admin: boolean) {
  const brand = await loadBrand();
  return brand.isUnread || (!admin && !brand.desktopApp) ? null : brand;
}

export async function GET(request: Request, context: { params: Promise<{ platform: string }> }) {
  if (request.method !== 'GET' || !isSameOrigin(request)) {
    return unavailable(403);
  }
  const session = await loadMe();
  if (session.kind !== 'ok') {
    return unavailable(403);
  }
  const admin = decidePage(session, entryByKey('general')).kind === 'allow';
  const { platform } = await context.params;
  const files = release();
  if (!files || !supported(platform)) {
    return downloadAnswer(request, unavailable(404), admin);
  }
  const query = new URL(request.url).searchParams;
  const refusal = checkDownload(query, session.me);
  if (refusal) {
    return downloadAnswer(request, refusal, admin);
  }
  const brand = await downloadBrand(admin);
  if (!brand) {
    return unavailable(403);
  }
  if (query.get('sha256') !== files[platform].sha256) {
    return downloadAnswer(request, unavailable(409), admin);
  }
  const home = await desktopHome(session.me.organisationId);
  const response = await fromMirror(files, platform, brand.name, home, request);
  return downloadAnswer(request, response, admin);
}
