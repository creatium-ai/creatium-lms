import 'server-only';
import { fetchCourseDiscussion } from '../../../../_api/community';
import { DiscussionCard } from './DiscussionCard';

/** The switch of the course's own space. Nothing while the company has Community off. */
export async function loadDiscussionCard(courseId: string) {
  const result = await fetchCourseDiscussion(courseId);
  if (!result.ok && (result.kind === 'forbidden' || result.kind === 'not_found')) {
    return null;
  }
  return <DiscussionCard courseId={courseId} settings={result.ok ? result.data : null} />;
}
