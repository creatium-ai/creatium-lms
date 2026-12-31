import 'server-only';
import { Notice } from '@open-lms/maker-ui';
import type { Course } from '../../../../_api/course-shape';
import { fetchAnnouncements } from '../../../../_api/course-announcements';
import { RetryButton } from '../../../_ui/StateActions';
import { CardTitle, Head, PanelCard } from '../_course/panel-styles';
import {
  addAnnouncementAction,
  deleteAnnouncementAction,
  editAnnouncementAction,
  moreAnnouncementsAction,
} from './actions';
import { AnnouncementsCard } from './AnnouncementsCard';
import { ANNOUNCEMENTS_COPY as C } from './copy';

const calls = {
  more: moreAnnouncementsAction,
  add: addAnnouncementAction,
  edit: editAnnouncementAction,
  remove: deleteAnnouncementAction,
};

/** The announcements in a course's Details, for someone who may change the course. */
export async function loadAnnouncementsCard({ id, published }: Course, maySend: boolean) {
  const result = await fetchAnnouncements(id);
  if (result.ok) {
    return (
      <AnnouncementsCard
        key={id}
        courseId={id}
        published={published}
        maySend={maySend}
        first={result.data}
        calls={calls}
      />
    );
  }
  return result.kind === 'forbidden' || result.kind === 'not_found' ? null : (
    <PanelCard>
      <Head>
        <CardTitle>{C.title}</CardTitle>
      </Head>
      <Notice tone="warning">{C.unread}</Notice>
      <RetryButton statusAlign="start" />
    </PanelCard>
  );
}
