import { myAnnouncements } from '../../../../../_api/course-announcements';
import { learnerRoute } from '../../../../learner-route';

export const GET = learnerRoute<unknown, { courseId: string }>(({ params }, request) =>
  myAnnouncements({
    courseId: params.courseId,
    cursor: new URL(request.url).searchParams.get('cursor') ?? undefined,
  }),
);
