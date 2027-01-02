import 'server-only';
import {
  BrandPicture,
  CourseWiki,
  MyCourseWiki,
  MyWikiDate,
  type WikiPictureParams,
} from '@open-lms/contracts';
import { callAdminApi } from './admin-call';
import { callApi } from './call';

const pathOf = (courseId: string) => `/courses/${encodeURIComponent(courseId)}/wiki`;

export const fetchCourseWiki = (courseId: string) =>
  callAdminApi({ path: pathOf(courseId), shape: CourseWiki });

/** The page to write on. Asked again, it answers the one that is there. */
export const startCourseWiki = (courseId: string) =>
  callAdminApi({ method: 'POST', path: pathOf(courseId), shape: CourseWiki });

/** For the signed-in learner, as it is now. */
export const fetchMyWiki = (courseId: string) =>
  callApi({ method: 'GET', path: `/me${pathOf(courseId)}`, shape: MyCourseWiki });

/** Only when it was last written on, without its words. */
export const fetchMyWikiDate = (courseId: string) =>
  callApi({
    ...{ method: 'GET', path: `/me${pathOf(courseId)}`, query: { only: 'date' } },
    shape: MyWikiDate,
  });

export const readMyWikiPicture = ({ courseId, pictureId }: WikiPictureParams) =>
  callApi({
    method: 'GET',
    path: `/me${pathOf(courseId)}/pictures/${encodeURIComponent(pictureId)}`,
    shape: BrandPicture,
  });
