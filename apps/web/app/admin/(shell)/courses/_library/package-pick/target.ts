import { AttachLibraryPackageBody, ModuleParams } from '@open-lms/contracts';

const version = AttachLibraryPackageBody.omit({ libraryItemId: true });

export interface ReviewedPackageTarget extends ModuleParams {
  revision: number;
  wasPublished: boolean;
}

interface Candidate {
  stored: boolean;
  courseId: string | null;
  moduleId: string | null;
  revision: number | null;
  wasPublished: boolean | null;
}

/** Use what was reviewed on screen. A synthetic or unsaved module is not a write target. */
export function reviewedTarget(candidate: Candidate): ReviewedPackageTarget | null {
  const { stored, courseId, moduleId, revision, wasPublished } = candidate;
  const place = ModuleParams.safeParse({ courseId, moduleId });
  const course = version.safeParse({ revision, wasPublished });
  return stored && place.success && course.success ? { ...place.data, ...course.data } : null;
}
