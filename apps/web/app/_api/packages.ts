import 'server-only';
import {
  AppendModulePackageQuery,
  Cmi5Package,
  CourseParams,
  ItemParams,
  ModuleParams,
  ScormPackage,
  UploadedCmi5Item,
  UploadedScormItem,
} from '@open-lms/contracts';
import type { z } from 'zod';
import type { ApiCallContext, ApiResult } from './call';
import { CourseModules } from './course-shape';
import { failed, forwardUpload } from './forward-upload';
import { isPackageKind, MAX_PACKAGE_BYTES } from './package-kind';
import { seenQuery } from './package-seen';

/** What every package is sent as. */
const ZIP = { type: 'application/zip', maxBytes: MAX_PACKAGE_BYTES } as const;
const SHAPES = { scorm: ScormPackage, cmi5: Cmi5Package } as const;
/** The page goes on from the course in the answer, so items of a newer type stay in it. */
const COURSE = { course: CourseModules } as const;
const PLACED_SHAPES = {
  scorm: UploadedScormItem.extend(COURSE),
  cmi5: UploadedCmi5Item.extend(COURSE),
} as const;

export type AddedPackage = ScormPackage | Cmi5Package;
export interface AddedItem {
  itemId: string;
  /** For a package with several lessons: the item of each. */
  itemIds?: string[];
  package: AddedPackage;
  course: CourseModules;
}

/** Where a package goes: a course that is one part, a module as a new item, or an item. */
export interface PackageTo {
  courseId: string;
  moduleId?: string;
  itemId?: string;
}

interface Target {
  path: string;
  method: 'PUT' | 'POST';
}

/** The API's address for it, or null when one of the ids is not an id. */
function targetOf(to: PackageTo): Target | null {
  if (to.moduleId !== undefined) {
    const params = ModuleParams.safeParse(to);
    return params.success
      ? {
          path: `/courses/${params.data.courseId}/modules/${params.data.moduleId}`,
          method: 'POST',
        }
      : null;
  }
  if (to.itemId !== undefined) {
    const params = ItemParams.safeParse(to);
    return params.success
      ? { path: `/courses/${params.data.courseId}/items/${params.data.itemId}`, method: 'PUT' }
      : null;
  }
  const params = CourseParams.safeParse(to);
  return params.success ? { path: `/courses/${params.data.courseId}`, method: 'PUT' } : null;
}

/** Passes a zip on to the API as it arrives, and waits while the API unpacks it. */
export const forwardZip = <T>(
  request: Request,
  target: Target,
  shape: z.ZodType<T>,
  context?: ApiCallContext,
): Promise<ApiResult<T>> => forwardUpload(request, { ...target, ...ZIP, shape }, context);

type Given = PackageTo & { kind: string };

const REFUSED = failed('validation_failed', 400);

/** A package for a course that is one part. */
export async function forwardPackage(
  request: Request,
  given: Given,
  context?: ApiCallContext,
): Promise<ApiResult<AddedPackage>> {
  const { courseId, kind } = given;
  const target = targetOf({ courseId });
  const seen = seenQuery(request);
  if (!target || seen === null || !isPackageKind(kind) || request.body === null) {
    return REFUSED;
  }
  const to = { ...target, path: `${target.path}/${kind}-package${seen}` };
  return forwardZip<AddedPackage>(request, to, SHAPES[kind], context);
}

/** A package for a place in a course: a module gets a new item, an item a new version. */
export async function forwardItemPackage(
  request: Request,
  given: Given,
  context?: ApiCallContext,
): Promise<ApiResult<AddedItem>> {
  const target = targetOf(given);
  const { kind } = given;
  const seen = seenQuery(request);
  const query = seen === null ? null : placeQuery(request, seen, target?.method);
  if (!target || query === null || !isPackageKind(kind) || request.body === null) {
    return REFUSED;
  }
  const to = { ...target, path: `${target.path}/${kind}-package${query}` };
  return forwardZip<AddedItem>(request, to, PLACED_SHAPES[kind], context);
}

/** Pass the reviewed state for appends only. Reject repeated values before forwarding a ZIP. */
function placeQuery(request: Request, seen: string, method?: Target['method']): string | null {
  if (method !== 'POST') {
    return seen;
  }
  const params = new URL(request.url).searchParams;
  const revisions = params.getAll('revision');
  const states = params.getAll('wasPublished');
  const parsed = AppendModulePackageQuery.safeParse({
    revision: revisions[0],
    wasPublished: states[0],
  });
  if (!parsed.success || revisions.length > 1 || states.length > 1) {
    return null;
  }
  const query = new URLSearchParams(seen);
  for (const [key, value] of Object.entries(parsed.data)) {
    if (value !== undefined) {
      query.set(key, String(value));
    }
  }
  return query.size ? `?${query}` : '';
}
