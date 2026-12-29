import { placeOf } from '../../../../../_course/outline-model';
import { PATHS } from '../../../../../_course/refused';
import { learnerPage, learnerTitle } from '../../../../../_guard/learner-page';
import { previewRefused, readPreviewOnce, titleOf } from '../../../../../_preview/load';
import { PreviewLesson } from '../../../../../_preview/PreviewLesson';
import { currentTheme } from '../../../../../_themes/current';

interface Props {
  params: Promise<{ courseId: string; itemId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export const generateMetadata = learnerTitle<Props>(async ({ params }) => {
  const { courseId, itemId } = await params;
  const result = await readPreviewOnce(courseId);
  return result.ok
    ? titleOf(placeOf(result.data, itemId)?.item.title ?? result.data.title)
    : 'Course';
});

/** One lesson of it. Opening it starts and saves nothing. */
export default learnerPage<Props>(async (_who, { params, searchParams }) => {
  const { courseId, itemId } = await params;
  const result = await readPreviewOnce(courseId);
  if (!result.ok) {
    return previewRefused(result.failure);
  }
  const openFailed = (await searchParams).open === 'failed';
  const { Panel } = await currentTheme();
  return (
    <Panel>
      <PreviewLesson
        key={itemId}
        outline={result.data}
        itemId={itemId}
        paths={PATHS}
        openFailed={openFailed}
      />
    </Panel>
  );
});
