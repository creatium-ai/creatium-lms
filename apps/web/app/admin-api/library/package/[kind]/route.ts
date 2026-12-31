import type { UploadedLibraryPackage } from '@open-lms/contracts';
import { forwardLibraryPackage } from '../../../../_api/library-package';
import { adminRoute } from '../../../admin-route';

export const POST = adminRoute<UploadedLibraryPackage, { kind: string }>(
  ({ params }, request) => forwardLibraryPackage(request, params),
  { paths: true },
);
