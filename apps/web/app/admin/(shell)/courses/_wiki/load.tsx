import 'server-only';
import type { Course } from '../../../../_api/course-shape';
import { fetchCourseWiki } from '../../../../_api/course-wiki';
import { RetryButton } from '../../../_ui/StateActions';
import { CardTitle, Head, PanelCard } from '../_course/panel-styles';
import { startWikiAction } from './actions';
import { WIKI_COPY as C } from './copy';
import { WikiCard } from './WikiCard';

/** The wiki in a course's Details, for someone who may change the course. */
export async function loadWikiCard({ id, published }: Pick<Course, 'id' | 'published'>) {
  const result = await fetchCourseWiki(id);
  if (result.ok) {
    const { page } = result.data;
    return (
      <WikiCard key={id} courseId={id} published={published} page={page} start={startWikiAction} />
    );
  }
  return result.kind === 'forbidden' || result.kind === 'not_found' ? null : (
    <PanelCard>
      <Head>
        <CardTitle>{C.title}</CardTitle>
      </Head>
      <p role="alert">{C.unread}</p>
      <RetryButton statusAlign="start" />
    </PanelCard>
  );
}
