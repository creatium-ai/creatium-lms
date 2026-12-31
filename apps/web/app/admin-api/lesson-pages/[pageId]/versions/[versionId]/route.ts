import { readPageVersion } from '../../../../../_api/lesson-pages';
import { adminRoute } from '../../../../admin-route';

interface Params {
  pageId: string;
  versionId: string;
}

export const GET = adminRoute(({ params }: { params: Params }) =>
  readPageVersion(params.pageId, params.versionId),
);
