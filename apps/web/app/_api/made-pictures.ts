import 'server-only';
import { CoursePictureSettings, MadePicture } from '@open-lms/contracts';
import { callAdminApi, type ApiResult, type ApiSession } from './admin-call';

const SETTINGS = '/admin/course-picture-settings';
const pathOf = (courseId: string): string =>
  `/courses/${encodeURIComponent(courseId)}/picture/make`;

/** Whether a picture can be made for a course, and how the last one went. */
export const fetchMadePicture = (
  courseId: string,
  session?: ApiSession,
  orderId?: string,
): Promise<ApiResult<MadePicture>> =>
  callAdminApi(
    {
      path: pathOf(courseId) + (orderId ? '?orderId=' + encodeURIComponent(orderId) : ''),
      shape: MadePicture,
    },
    session,
  );

/** Has the API start a picture, on the company's own key. It answers before the picture is there. */
export const orderMadePicture = (
  courseId: string,
  session?: ApiSession,
): Promise<ApiResult<MadePicture>> =>
  callAdminApi({ method: 'POST', path: pathOf(courseId), shape: MadePicture }, session);

export const fetchPictureSettings = (
  session?: ApiSession,
): Promise<ApiResult<CoursePictureSettings>> =>
  callAdminApi({ path: SETTINGS, shape: CoursePictureSettings }, session);

export const savePictureSettings = (
  forNewCourses: boolean,
  session?: ApiSession,
): Promise<ApiResult<CoursePictureSettings>> =>
  callAdminApi(
    { method: 'PUT', path: SETTINGS, body: { forNewCourses }, shape: CoursePictureSettings },
    session,
  );
