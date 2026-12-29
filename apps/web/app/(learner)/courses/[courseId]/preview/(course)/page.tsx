import { isSingle, itemsOf } from '../../../../_course/outline-model';
import { PATHS } from '../../../../_course/refused';
import { learnerPage, learnerTitle } from '../../../../_guard/learner-page';
import { aboutOf, previewRefused, readPreviewOnce, titleOf } from '../../../../_preview/load';
import { PreviewCourse } from '../../../../_preview/PreviewCourse';
import { PreviewLesson } from '../../../../_preview/PreviewLesson';
import { currentTheme } from '../../../../_themes/current';

interface Props {
  params: Promise<{ courseId: string }>;
}

export const generateMetadata = learnerTitle<Props>(async ({ params }) => {
  const result = await readPreviewOnce((await params).courseId);
  return result.ok ? titleOf(result.data.title) : 'Course';
});

/** A course as its learners see it, for its author. Opening it starts and saves nothing. */
export default learnerPage<Props>(async (_who, { params }) => {
  const { courseId } = await params;
  const result = await readPreviewOnce(courseId);
  if (!result.ok) {
    return previewRefused(result.failure);
  }
  const outline = result.data;
  const [{ Course, Panel }, about] = await Promise.all([currentTheme(), aboutOf(courseId)]);
  const only = isSingle(outline) ? itemsOf(outline)[0] : undefined;
  return only === undefined ? (
    <PreviewCourse outline={outline} about={about} screen={Course} />
  ) : (
    <Panel>
      <PreviewLesson outline={outline} itemId={only.id} about={about} paths={PATHS} />
    </Panel>
  );
});
