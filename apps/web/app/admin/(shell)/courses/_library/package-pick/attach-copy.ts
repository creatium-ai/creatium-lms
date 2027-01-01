import type { CourseModules } from '../../../../../_api/course-shape';
import type { ApiFailure } from '../../../../../_api/call';
import type { AttachLibraryPackageAnswer } from '../../_actions/attach-library-package';

export interface PackageReview {
  modules: CourseModules | null;
  published?: true;
}

export interface AttachNotice {
  message: string;
  review?: PackageReview;
  chooseAgain?: boolean;
}

const CHANGED = 'The course changed. Review it before attaching a package.';
const LOST = 'The package may have been attached. Review the course before trying again.';
const CHOOSE_AGAIN = {
  not_found:
    'The package or module is no longer available. Choose another package or review the course.',
  package_refused: 'This package could not be attached. Choose another package.',
};
const FULL = {
  module_full: 'This package does not fit in the module.',
  course_full: 'This package does not fit in the course.',
};
const REFUSED: Readonly<Record<string, string>> = {
  unauthenticated: 'Sign in again to attach a package.',
  forbidden: 'You no longer have permission to attach a package.',
  content_unavailable: 'Package attachment is unavailable on this server.',
};

function packageRefusal(paths: ApiFailure['paths']): AttachNotice {
  return {
    message: paths?.includes('ordered_package_already_in_course')
      ? 'This course has active or recently removed lessons from this SCORM package. Choose another package.'
      : CHOOSE_AGAIN.package_refused,
    chooseAgain: true,
  };
}

function refusedNotice({ code, paths }: ApiFailure): AttachNotice {
  switch (code) {
    case 'conflict':
      if (paths?.includes('wasPublished')) {
        return {
          message: 'The course was published. Review it before attaching a package.',
          review: { modules: null, published: true },
        };
      }
      return { message: CHANGED, review: { modules: null } };
    case 'modules_changed':
      return { message: CHANGED, review: { modules: null } };
    case 'not_found':
      return { message: CHOOSE_AGAIN[code], chooseAgain: true, review: { modules: null } };
    case 'package_refused':
      return packageRefusal(paths);
    case 'module_full':
    case 'course_full':
      return { message: FULL[code], review: { modules: null } };
    default:
      return {
        message:
          REFUSED[code] ?? 'The package could not be attached. Reopen the picker to try again.',
      };
  }
}

export function attachNotice(
  answer: Exclude<AttachLibraryPackageAnswer, { kind: 'attached' }>,
): AttachNotice {
  switch (answer.kind) {
    case 'uncertain':
      return { message: LOST, review: { modules: answer.modules } };
    case 'invalid':
      return { message: CHANGED, review: { modules: null } };
    case 'refused':
      return refusedNotice(answer.failure);
  }
}
