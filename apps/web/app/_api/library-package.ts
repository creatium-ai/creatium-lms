import 'server-only';
import {
  LibraryPackageParams,
  LibraryPackageUploadQuery,
  UploadedLibraryPackage,
} from '@open-lms/contracts';
import type { ApiResult } from './call';
import { failed } from './forward-upload';
import { forwardZip } from './packages';

const REFUSED = failed('validation_failed', 400);

/** Streams a library ZIP to the API with the caller's original upload key. */
export async function forwardLibraryPackage(
  request: Request,
  params: { kind: string },
): Promise<ApiResult<UploadedLibraryPackage>> {
  const place = LibraryPackageParams.safeParse(params);
  const entries = [...new URL(request.url).searchParams.entries()];
  const query = LibraryPackageUploadQuery.safeParse(Object.fromEntries(entries));
  if (!place.success || !query.success || entries.length !== 1 || request.body === null) {
    return REFUSED;
  }

  const { kind } = place.data;
  const { key } = query.data;
  const target = { path: `/library-items/packages/${kind}?key=${key}`, method: 'POST' } as const;
  return forwardZip(
    request,
    target,
    UploadedLibraryPackage.refine((item) => item.kind === kind),
  );
}
