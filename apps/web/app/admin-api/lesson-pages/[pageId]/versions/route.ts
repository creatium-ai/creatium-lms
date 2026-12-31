import type { PageParams } from '@open-lms/contracts';
import { listPageVersions } from '../../../../_api/lesson-pages';
import { adminRoute } from '../../../admin-route';

export const GET = adminRoute(({ params }: { params: PageParams }) =>
  listPageVersions(params.pageId),
);
