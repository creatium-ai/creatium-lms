import type { Course } from '../../../../_api/course-shape';
import { isPackageKind } from '../../../../_api/package-kind';
import { PACKAGE_COPY } from '../_package/package-copy';
import { packagePath } from '../_package/paths';
import { videoPath } from '../_upload/paths';
import { UPLOAD_COPY } from '../_upload/upload-copy';
import { contentPath, editPath, type CourseState } from './model';

export interface Way {
  label: string;
  href: string;
}

const ADD_LENGTH = 'Add the length';
const ADD_CONTENT = 'Add content';

/** What a draft needs before it can be published, and where that is given. Null when nothing. */
export function nextWay(course: Pick<Course, 'id' | 'content'>, state: CourseState): Way | null {
  if (state === 'no_content') {
    return { label: ADD_CONTENT, href: contentPath(course.id) };
  }
  if (state !== 'needs_length') {
    return null;
  }
  const path = course.content === null ? contentPath : editPath;
  return { label: ADD_LENGTH, href: path(course.id) };
}

/**
 * The files a course can take. One that opens a single thing gets another of the same type in its
 * place. A library item starts as an empty course that waits for its file: whoever leaves before
 * the file is in finds the way back here, and the video page carries on with what was sent.
 */
export function fileWays({ id, content, moduleCounts }: Course): Way[] {
  if (content?.kind === 'video') {
    return [{ label: UPLOAD_COPY.replace, href: videoPath(id) }];
  }
  if (content !== null) {
    return isPackageKind(content.kind)
      ? [{ label: PACKAGE_COPY.replace, href: packagePath(id) }]
      : [];
  }
  return moduleCounts === undefined
    ? [
        { label: UPLOAD_COPY.upload, href: videoPath(id) },
        { label: PACKAGE_COPY.upload, href: packagePath(id) },
      ]
    : [];
}
