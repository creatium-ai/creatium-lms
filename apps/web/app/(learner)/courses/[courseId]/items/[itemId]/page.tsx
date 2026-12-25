import { dueDayOf } from '../../../../_course/due-day';
import { ItemView } from '../../../../_course/ItemView';
import { isSingle, placeOf } from '../../../../_course/outline-model';
import { readOutlineOnce } from '../../../../_course/read';
import { courseRefused, PATHS } from '../../../../_course/refused';
import { learnerPage, learnerTitle } from '../../../../_guard/learner-page';
import { currentTheme } from '../../../../_themes/current';

interface Props {
  params: Promise<{ courseId: string; itemId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const UNNAMED = 'Course';

export const generateMetadata = learnerTitle<Props>(async ({ params }) => {
  const { courseId, itemId } = await params;
  const result = await readOutlineOnce(courseId);
  return result.ok ? (placeOf(result.data, itemId)?.item.title ?? result.data.title) : UNNAMED;
});

// The page only reads. An item starts, and completes, on what the learner does on it.
export default learnerPage<Props>(async (_context, { params, searchParams }) => {
  const { courseId, itemId } = await params;
  const result = await readOutlineOnce(courseId);
  if (!result.ok) {
    return courseRefused(result.failure);
  }
  const outline = result.data;
  // One of several lessons shows no day.
  const dueAt = isSingle(outline) ? await dueDayOf(courseId, outline) : outline.dueAt;
  const openFailed = (await searchParams).open === 'failed';
  const { Panel } = await currentTheme();
  return (
    <Panel>
      <ItemView
        key={itemId}
        outline={{ ...outline, dueAt }}
        itemId={itemId}
        paths={PATHS}
        openFailed={openFailed}
      />
    </Panel>
  );
});
