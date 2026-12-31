import { restorePageVersion } from '../../../../../../_api/lesson-pages';
import { adminRoute } from '../../../../../admin-route';

interface Params {
  pageId: string;
  versionId: string;
}

export const POST = adminRoute(
  ({ params, body }: { params: Params; body: unknown }) =>
    restorePageVersion(params.pageId, params.versionId, body),
  { body: true },
);
